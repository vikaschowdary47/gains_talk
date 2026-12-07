import "server-only";
import type { DB, Settings } from "../types";
import { db, type Tx } from "./client";
import { decryptSecret, encryptSecret } from "./secrets";

/**
 * Loads and saves one coach's workspace: settings plus their clients,
 * messages, promises, wins, pending contacts and (owner only) leads.
 *
 * The rest of the app works with the familiar in-memory `DB` object. Here it
 * maps onto real tables, one row per client, message, promise and so on. When
 * saving, only rows that actually changed are written, inside one transaction.
 *
 * Every workspace has a version number. A save checks that nobody else saved
 * since this copy was loaded; if they did, it throws SaveConflict and the
 * caller loads fresh data and tries again (see updateDB in lib/store.ts).
 */

export class SaveConflict extends Error {
  constructor() {
    super("Someone else saved this workspace first.");
  }
}

type Item = { id: string };
type Columns = Record<string, string | number | boolean | null>;

interface Collection {
  /** Field on the DB object. */
  key: "contacts" | "messages" | "promises" | "wins" | "pending" | "leads";
  table: string;
  /** Plain columns kept next to the full JSON, for lookups and indexes. */
  columns: (item: never) => Columns;
}

const isoOrNull = (v: unknown): string | null => {
  if (typeof v !== "string") return null;
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
};

const COLLECTIONS: Collection[] = [
  {
    key: "contacts",
    table: "clients",
    columns: (c: DB["contacts"][number]) => ({ name: c.name ?? "", is_client: !!c.isClient }),
  },
  {
    key: "messages",
    table: "messages",
    columns: (m: DB["messages"][number]) => ({
      client_id: m.clientId ?? "",
      channel: m.channel,
      direction: m.direction === "out" ? "out" : "in",
      status: m.status,
      external_id: m.externalId ?? null,
      sent_at: isoOrNull(m.at),
    }),
  },
  {
    key: "promises",
    table: "coach_promises",
    columns: (p: DB["promises"][number]) => ({ client_id: p.clientId ?? null, done: !!p.done }),
  },
  {
    key: "wins",
    table: "wins",
    columns: (w: DB["wins"][number]) => ({ client_id: w.clientId ?? null, type: w.type }),
  },
  { key: "pending", table: "pending_contacts", columns: () => ({}) },
  {
    key: "leads",
    table: "leads",
    columns: (l: NonNullable<DB["leads"]>[number]) => ({ instagram: l.instagram ?? "" }),
  },
];

/** What a workspace looked like when loaded, so a save can write only the differences. */
interface Snapshot {
  version: number;
  settings: string;
  webhookLog: string;
  dataVersion: number;
  instagram: string;
  rows: Record<string, Map<string, string>>;
}

const snapshots = new WeakMap<DB, Snapshot>();

const rowKey = (item: unknown, position: number) => `${position}|${JSON.stringify(item)}`;

type Instagram = NonNullable<Settings["instagram"]>;

function splitSettings(s: Settings): { rest: Omit<Settings, "instagram">; instagram?: Instagram } {
  const { instagram, ...rest } = s;
  return { rest, instagram };
}

function takeSnapshot(data: DB, version: number): Snapshot {
  const { rest, instagram } = splitSettings(data.settings);
  const rows: Snapshot["rows"] = {};
  for (const c of COLLECTIONS) {
    const map = new Map<string, string>();
    ((data[c.key] ?? []) as Item[]).forEach((item, i) => map.set(item.id, rowKey(item, i)));
    rows[c.table] = map;
  }
  return {
    version,
    settings: JSON.stringify(rest),
    webhookLog: JSON.stringify(data.webhookLog ?? []),
    dataVersion: data.version,
    instagram: JSON.stringify(instagram ?? null),
    rows,
  };
}

/** The coach's workspace, or null if they don't have one yet. */
export async function loadWorkspace(coachId: string): Promise<DB | null> {
  const sql = db();
  const [ws] = await sql<{ settings: Settings; webhook_log: DB["webhookLog"]; data_version: number; version: string }[]>`
    select settings, webhook_log, data_version, version from workspaces where coach_id = ${coachId}`;
  if (!ws) return null;

  const [lists, [ig]] = await Promise.all([
    Promise.all(
      COLLECTIONS.map((c) => sql<{ data: Item }[]>`
        select data from ${sql(c.table)} where coach_id = ${coachId} order by position, id`),
    ),
    sql<{ instagram_user_id: string; username: string | null; access_token_encrypted: string; expires_at: Date | null; connected_at: Date }[]>`
      select instagram_user_id, username, access_token_encrypted, expires_at, connected_at
      from instagram_connections where coach_id = ${coachId}`,
  ]);

  const settings: Settings = { ...ws.settings };
  if (ig) {
    const token = decryptSecret(ig.access_token_encrypted);
    if (token) {
      settings.instagram = {
        userId: ig.instagram_user_id,
        username: ig.username ?? undefined,
        token,
        expiresAt: ig.expires_at?.toISOString() ?? "",
        connectedAt: ig.connected_at.toISOString(),
      };
    }
  }

  const data = {
    version: ws.data_version,
    settings,
    webhookLog: ws.webhook_log ?? [],
  } as DB;
  COLLECTIONS.forEach((c, i) => {
    (data as unknown as Record<string, Item[]>)[c.key] = lists[i].map((r) => r.data);
  });
  if (!data.leads?.length) delete data.leads;

  snapshots.set(data, takeSnapshot(data, Number(ws.version)));
  return data;
}

/**
 * Save the changes made to a loaded workspace (or create it).
 * With `checkVersion`, throws SaveConflict if someone else saved first.
 */
export async function saveWorkspace(coachId: string, data: DB, opts: { checkVersion: boolean }): Promise<void> {
  const before = snapshots.get(data);
  const after = takeSnapshot(data, 0);
  const { rest, instagram } = splitSettings(data.settings);

  const newVersion = await db().begin(async (tx) => {
    const [ws] = await tx<{ version: string }[]>`
      select version from workspaces where coach_id = ${coachId} for update`;

    let version: number;
    if (!ws) {
      if (before && before.version > 0) throw new SaveConflict();
      await tx`
        insert into workspaces (coach_id, settings, webhook_log, data_version, version)
        values (${coachId}, ${tx.json(rest as never)}, ${tx.json((data.webhookLog ?? []) as never)}, ${data.version}, 1)`;
      version = 1;
    } else {
      if (opts.checkVersion && before && Number(ws.version) !== before.version) throw new SaveConflict();
      const settingsChanged = !before || before.settings !== after.settings || before.webhookLog !== after.webhookLog || before.dataVersion !== after.dataVersion;
      const [row] = await tx<{ version: string }[]>`
        update workspaces set
          ${settingsChanged
            ? tx`settings = ${tx.json(rest as never)}, webhook_log = ${tx.json((data.webhookLog ?? []) as never)}, data_version = ${data.version},`
            : tx``}
          version = version + 1,
          updated_at = now()
        where coach_id = ${coachId}
        returning version`;
      version = Number(row.version);
    }

    for (const c of COLLECTIONS) await saveCollection(tx, coachId, c, data, before?.rows[c.table], after.rows[c.table]);
    if (!before || before.instagram !== after.instagram) await saveInstagram(tx, coachId, instagram);
    return version;
  });

  after.version = newVersion;
  snapshots.set(data, after);
}

async function saveCollection(
  tx: Tx,
  coachId: string,
  c: Collection,
  data: DB,
  before: Map<string, string> | undefined,
  after: Map<string, string>,
) {
  const items = (data[c.key] ?? []) as Item[];
  const changed = items
    .map((item, position) => ({ item, position }))
    .filter(({ item }) => before?.get(item.id) !== after.get(item.id));
  const removed = before ? [...before.keys()].filter((id) => !after.has(id)) : [];

  if (removed.length) {
    await tx`delete from ${tx(c.table)} where coach_id = ${coachId} and id in ${tx(removed)}`;
  }
  if (!changed.length) return;

  // A list can briefly hold the same id twice; keep the last copy.
  const byId = new Map(changed.map((x) => [x.item.id, x]));
  const rows = [...byId.values()].map(({ item, position }) => ({
    coach_id: coachId,
    id: item.id,
    position,
    ...c.columns(item as never),
    data: tx.json(item as never),
    updated_at: new Date(),
  }));
  const columns = Object.keys(rows[0]);
  const updates = columns.filter((col) => col !== "coach_id" && col !== "id");

  for (let i = 0; i < rows.length; i += 500) {
    await tx`
      insert into ${tx(c.table)} ${tx(rows.slice(i, i + 500) as never, columns)}
      on conflict (coach_id, id) do update set
      ${tx.unsafe(updates.map((col) => `"${col}" = excluded."${col}"`).join(", "))}`;
  }
}

async function saveInstagram(tx: Tx, coachId: string, ig: Instagram | undefined) {
  if (!ig?.userId || !ig.token) {
    await tx`delete from instagram_connections where coach_id = ${coachId}`;
    return;
  }
  // One Instagram account belongs to one coach: connecting it here unlinks it elsewhere.
  await tx`delete from instagram_connections where instagram_user_id = ${ig.userId} and coach_id <> ${coachId}`;
  await tx`
    insert into instagram_connections (coach_id, instagram_user_id, username, access_token_encrypted, expires_at, connected_at)
    values (${coachId}, ${ig.userId}, ${ig.username ?? null}, ${encryptSecret(ig.token)}, ${isoOrNull(ig.expiresAt)}, ${isoOrNull(ig.connectedAt) ?? new Date().toISOString()})
    on conflict (coach_id) do update set
      instagram_user_id = excluded.instagram_user_id,
      username = excluded.username,
      access_token_encrypted = excluded.access_token_encrypted,
      expires_at = excluded.expires_at,
      connected_at = excluded.connected_at`;
}

/** Remove everything in a coach's workspace (used by "Start over"). Early-access leads are kept. */
export async function deleteWorkspace(coachId: string): Promise<void> {
  await db().begin(async (tx) => {
    for (const c of COLLECTIONS) {
      if (c.key !== "leads") await tx`delete from ${tx(c.table)} where coach_id = ${coachId}`;
    }
    await tx`delete from checkin_links where coach_id = ${coachId}`;
    await tx`delete from instagram_connections where coach_id = ${coachId}`;
    await tx`delete from workspaces where coach_id = ${coachId}`;
  });
}

/** Forget what a loaded copy looked like, so the next save writes everything. */
export function forgetSnapshot(data: DB): void {
  snapshots.delete(data);
}
