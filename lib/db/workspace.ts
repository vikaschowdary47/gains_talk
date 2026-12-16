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

/** A team coach tried to change something that isn't theirs (another coach's client, team settings...). */
export class NotAllowed extends Error {
  constructor(what: string) {
    super(`Not allowed: ${what}`);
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
    columns: (c: DB["contacts"][number]) => ({ name: c.name ?? "", is_client: !!c.isClient, assigned_coach_id: c.coachId ?? null }),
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
  whatsapp: string;
  rows: Record<string, Map<string, string>>;
}

const snapshots = new WeakMap<DB, Snapshot>();

/**
 * Rows a team coach isn't allowed to see are taken out of their copy and kept
 * here, so saving their copy puts them back untouched.
 */
const hiddenRows = new WeakMap<DB, Record<string, { full: Item[]; hidden: Set<string> }>>();

/** The client a row belongs to, for permission checks. */
function clientOf(key: Collection["key"], item: Record<string, unknown>): string | undefined {
  if (key === "contacts") return item.id as string;
  if (key === "messages" || key === "promises" || key === "wins") return (item.clientId as string) || undefined;
  return undefined;
}

/**
 * Narrow a loaded workspace to what a team coach may see: their clients (or all
 * clients when the team allows it), and none of the team-only lists.
 */
export function hideFromCoach(data: DB, visibleClients: Set<string> | null): void {
  const stash: Record<string, { full: Item[]; hidden: Set<string> }> = {};
  for (const c of COLLECTIONS) {
    const full = (data[c.key] ?? []) as Item[];
    const teamOnly = c.key === "pending" || c.key === "leads";
    const hidden = new Set<string>();
    for (const item of full) {
      const client = clientOf(c.key, item as unknown as Record<string, unknown>);
      if (teamOnly || (visibleClients && (!client || !visibleClients.has(client)))) hidden.add(item.id);
    }
    if (!hidden.size) continue;
    stash[c.key] = { full, hidden };
    (data as unknown as Record<string, Item[]>)[c.key] = full.filter((x) => !hidden.has(x.id));
  }
  hiddenRows.set(data, stash);
}

/** Put hidden rows back where they were, around whatever the coach changed. */
function withHiddenRows(data: DB, key: Collection["key"]): Item[] {
  const visible = (data[key] ?? []) as Item[];
  const stash = hiddenRows.get(data)?.[key];
  if (!stash) return visible;
  const queue = [...visible];
  const out: Item[] = [];
  for (const item of stash.full) {
    if (stash.hidden.has(item.id)) out.push(item);
    else if (queue.length) out.push(queue.shift()!);
  }
  return out.concat(queue);
}

/** Who is saving, when it's a team coach: the clients they may change. */
export interface CoachLimits {
  editableClients: Set<string>;
}

const contentOf = (key: string | undefined) => (key ? key.slice(key.indexOf("|") + 1) : undefined);

function checkCoachChanges(c: Collection, before: Map<string, string> | undefined, items: Item[], limits: CoachLimits) {
  const after = new Map(items.map((x) => [x.id, JSON.stringify(x)]));
  const touched: Record<string, unknown>[] = [];
  for (const [id, json] of after) {
    const old = contentOf(before?.get(id));
    if (old === json) continue; // unchanged (moving position is fine)
    touched.push(JSON.parse(json));
    if (old) touched.push(JSON.parse(old));
  }
  for (const [id, key] of before ?? []) if (!after.has(id)) touched.push(JSON.parse(contentOf(key)!));
  for (const row of touched) {
    if (c.key === "pending" || c.key === "leads") throw new NotAllowed(`team ${c.table}`);
    const client = clientOf(c.key, row);
    if (!client || !limits.editableClients.has(client)) throw new NotAllowed(`a client who isn't yours`);
  }
  if (c.key === "contacts") {
    // Only the team admin assigns clients.
    for (const [id, json] of after) {
      const old = contentOf(before?.get(id));
      if (old && (JSON.parse(old).coachId ?? null) !== (JSON.parse(json).coachId ?? null)) throw new NotAllowed("assigning clients");
    }
  }
}

const rowKey = (item: unknown, position: number) => `${position}|${JSON.stringify(item)}`;

type Instagram = NonNullable<Settings["instagram"]>;
type WhatsApp = NonNullable<Settings["whatsapp"]>;

/** Connections (with their tokens) live in their own tables, encrypted, not in the settings JSON. */
function splitSettings(s: Settings): { rest: Omit<Settings, "instagram" | "whatsapp">; instagram?: Instagram; whatsapp?: WhatsApp } {
  const { instagram, whatsapp, ...rest } = s;
  return { rest, instagram, whatsapp };
}

function takeSnapshot(data: DB, version: number): Snapshot {
  const { rest, instagram, whatsapp } = splitSettings(data.settings);
  const rows: Snapshot["rows"] = {};
  for (const c of COLLECTIONS) {
    const map = new Map<string, string>();
    withHiddenRows(data, c.key).forEach((item, i) => map.set(item.id, rowKey(item, i)));
    rows[c.table] = map;
  }
  return {
    version,
    settings: JSON.stringify(rest),
    webhookLog: JSON.stringify(data.webhookLog ?? []),
    dataVersion: data.version,
    instagram: JSON.stringify(instagram ?? null),
    whatsapp: JSON.stringify(whatsapp ?? null),
    rows,
  };
}

/** The coach's workspace, or null if they don't have one yet. */
export async function loadWorkspace(teamId: string): Promise<DB | null> {
  const sql = db();
  const [ws] = await sql<{ settings: Settings; webhook_log: DB["webhookLog"]; data_version: number; version: string }[]>`
    select settings, webhook_log, data_version, version from workspaces where team_id = ${teamId}`;
  if (!ws) return null;

  const [lists, [ig], [wa]] = await Promise.all([
    Promise.all(
      COLLECTIONS.map((c) => sql<{ data: Item }[]>`
        select data from ${sql(c.table)} where team_id = ${teamId} order by position, id`),
    ),
    sql<{ instagram_user_id: string; username: string | null; access_token_encrypted: string; expires_at: Date | null; connected_at: Date }[]>`
      select instagram_user_id, username, access_token_encrypted, expires_at, connected_at
      from instagram_connections where team_id = ${teamId}`,
    sql<{ phone_number_id: string; waba_id: string; access_token_encrypted: string; details: Partial<WhatsApp> & { pinEncrypted?: string }; connected_at: Date }[]>`
      select phone_number_id, waba_id, access_token_encrypted, details, connected_at
      from whatsapp_connections where team_id = ${teamId}`,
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

  if (wa) {
    const token = decryptSecret(wa.access_token_encrypted);
    if (token) {
      const { pinEncrypted, ...details } = wa.details ?? {};
      settings.whatsapp = {
        ...details,
        businessApp: Boolean(details.businessApp),
        phoneId: wa.phone_number_id,
        wabaId: wa.waba_id,
        token,
        pin: pinEncrypted ? decryptSecret(pinEncrypted) ?? undefined : undefined,
        connectedAt: wa.connected_at.toISOString(),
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
export async function saveWorkspace(teamId: string, data: DB, opts: { checkVersion: boolean; coach?: CoachLimits }): Promise<void> {
  const before = snapshots.get(data);
  const after = takeSnapshot(data, 0);
  const { rest, instagram, whatsapp } = splitSettings(data.settings);

  const newVersion = await db().begin(async (tx) => {
    const [ws] = await tx<{ version: string }[]>`
      select version from workspaces where team_id = ${teamId} for update`;

    let version: number;
    if (!ws) {
      if (before && before.version > 0) throw new SaveConflict();
      await tx`
        insert into workspaces (team_id, settings, webhook_log, data_version, version)
        values (${teamId}, ${tx.json(rest as never)}, ${tx.json((data.webhookLog ?? []) as never)}, ${data.version}, 1)`;
      version = 1;
    } else {
      if (opts.checkVersion && before && Number(ws.version) !== before.version) throw new SaveConflict();
      // Team settings are the admin's: a coach's copy never writes them.
      const settingsChanged = !opts.coach && (!before || before.settings !== after.settings || before.webhookLog !== after.webhookLog || before.dataVersion !== after.dataVersion);
      const [row] = await tx<{ version: string }[]>`
        update workspaces set
          ${settingsChanged
            ? tx`settings = ${tx.json(rest as never)}, webhook_log = ${tx.json((data.webhookLog ?? []) as never)}, data_version = ${data.version},`
            : tx``}
          version = version + 1,
          updated_at = now()
        where team_id = ${teamId}
        returning version`;
      version = Number(row.version);
    }

    if (opts.coach) {
      for (const c of COLLECTIONS) checkCoachChanges(c, before?.rows[c.table], withHiddenRows(data, c.key), opts.coach);
    }
    for (const c of COLLECTIONS) await saveCollection(tx, teamId, c, data, before?.rows[c.table], after.rows[c.table]);
    if (!opts.coach && (!before || before.instagram !== after.instagram)) await saveInstagram(tx, teamId, instagram);
    if (!opts.coach && (!before || before.whatsapp !== after.whatsapp)) await saveWhatsApp(tx, teamId, whatsapp);
    return version;
  });

  after.version = newVersion;
  snapshots.set(data, after);
}

async function saveCollection(
  tx: Tx,
  teamId: string,
  c: Collection,
  data: DB,
  before: Map<string, string> | undefined,
  after: Map<string, string>,
) {
  const items = withHiddenRows(data, c.key);
  const changed = items
    .map((item, position) => ({ item, position }))
    .filter(({ item }) => before?.get(item.id) !== after.get(item.id));
  const removed = before ? [...before.keys()].filter((id) => !after.has(id)) : [];

  if (removed.length) {
    await tx`delete from ${tx(c.table)} where team_id = ${teamId} and id in ${tx(removed)}`;
  }
  if (!changed.length) return;

  // A list can briefly hold the same id twice; keep the last copy.
  const byId = new Map(changed.map((x) => [x.item.id, x]));
  const rows = [...byId.values()].map(({ item, position }) => ({
    team_id: teamId,
    id: item.id,
    position,
    ...c.columns(item as never),
    data: tx.json(item as never),
    updated_at: new Date(),
  }));
  const columns = Object.keys(rows[0]);
  const updates = columns.filter((col) => col !== "team_id" && col !== "id");

  for (let i = 0; i < rows.length; i += 500) {
    await tx`
      insert into ${tx(c.table)} ${tx(rows.slice(i, i + 500) as never, columns)}
      on conflict (team_id, id) do update set
      ${tx.unsafe(updates.map((col) => `"${col}" = excluded."${col}"`).join(", "))}`;
  }
}

async function saveInstagram(tx: Tx, teamId: string, ig: Instagram | undefined) {
  if (!ig?.userId || !ig.token) {
    await tx`delete from instagram_connections where team_id = ${teamId}`;
    return;
  }
  // One Instagram account belongs to one coach: connecting it here unlinks it elsewhere.
  await tx`delete from instagram_connections where instagram_user_id = ${ig.userId} and team_id <> ${teamId}`;
  await tx`
    insert into instagram_connections (team_id, instagram_user_id, username, access_token_encrypted, expires_at, connected_at)
    values (${teamId}, ${ig.userId}, ${ig.username ?? null}, ${encryptSecret(ig.token)}, ${isoOrNull(ig.expiresAt)}, ${isoOrNull(ig.connectedAt) ?? new Date().toISOString()})
    on conflict (team_id) do update set
      instagram_user_id = excluded.instagram_user_id,
      username = excluded.username,
      access_token_encrypted = excluded.access_token_encrypted,
      expires_at = excluded.expires_at,
      connected_at = excluded.connected_at`;
}

async function saveWhatsApp(tx: Tx, teamId: string, wa: WhatsApp | undefined) {
  if (!wa?.phoneId || !wa.token) {
    await tx`delete from whatsapp_connections where team_id = ${teamId}`;
    return;
  }
  const { token, pin, phoneId, wabaId, connectedAt, ...rest } = wa;
  const details = { ...rest, ...(pin ? { pinEncrypted: encryptSecret(pin) } : {}) };
  // One number belongs to one team: connecting it here unlinks it elsewhere.
  await tx`delete from whatsapp_connections where phone_number_id = ${phoneId} and team_id <> ${teamId}`;
  await tx`
    insert into whatsapp_connections (team_id, phone_number_id, waba_id, access_token_encrypted, details, connected_at)
    values (${teamId}, ${phoneId}, ${wabaId}, ${encryptSecret(token)}, ${tx.json(details as never)}, ${isoOrNull(connectedAt) ?? new Date().toISOString()})
    on conflict (team_id) do update set
      phone_number_id = excluded.phone_number_id,
      waba_id = excluded.waba_id,
      access_token_encrypted = excluded.access_token_encrypted,
      details = excluded.details,
      connected_at = excluded.connected_at`;
}

/** Remove everything in a coach's workspace (used by "Start over"). Early-access leads are kept. */
export async function deleteWorkspace(teamId: string): Promise<void> {
  await db().begin(async (tx) => {
    for (const c of COLLECTIONS) {
      if (c.key !== "leads") await tx`delete from ${tx(c.table)} where team_id = ${teamId}`;
    }
    await tx`delete from checkin_links where team_id = ${teamId}`;
    await tx`delete from instagram_connections where team_id = ${teamId}`;
    await tx`delete from whatsapp_connections where team_id = ${teamId}`;
    await tx`delete from workspaces where team_id = ${teamId}`;
  });
}

/** Forget what a loaded copy looked like, so the next save writes everything. */
export function forgetSnapshot(data: DB): void {
  snapshots.delete(data);
}
