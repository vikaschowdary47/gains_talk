import "server-only";
import type { DB } from "../types";
import { OWNER } from "../team-context";
import { db } from "../db/client";
import { loadWorkspace, saveWorkspace, deleteWorkspace } from "../db/workspace";
import { saveFile } from "../db/files";
import { legacyPasswordHash } from "../accounts";

/**
 * One-time copy of everything in the old Upstash Redis store into Supabase:
 * coach accounts, invites, check-in links, each coach's workspace, and the
 * uploaded voice notes and photos. Upstash itself is only read, never changed.
 *
 * Workspaces that already have clients or messages in Supabase are skipped unless `overwrite` is set, so
 * running it twice is safe.
 */

const PREFIX = process.env.STORE_PREFIX || "gainstalk";

function upstashConfig(): { url: string; token: string } | null {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "";
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";
  return url && token ? { url, token } : null;
}

export function upstashConnected(): boolean {
  return upstashConfig() !== null;
}

async function redis<T>(command: (string | number)[]): Promise<T> {
  const cfg = upstashConfig();
  if (!cfg) throw new Error("Upstash isn't connected (KV_REST_API_URL / KV_REST_API_TOKEN are missing).");
  const res = await fetch(cfg.url, {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
    body: JSON.stringify(command),
    cache: "no-store",
  });
  const body = (await res.json().catch(() => ({}))) as { result?: T; error?: string };
  if (!res.ok || body.error) throw new Error(`Upstash ${command[0]} failed: ${body.error ?? res.status}`);
  return body.result as T;
}

async function keysMatching(pattern: string): Promise<string[]> {
  const keys: string[] = [];
  let cursor = "0";
  do {
    const [next, batch] = await redis<[string, string[]]>(["SCAN", cursor, "MATCH", pattern, "COUNT", 200]);
    keys.push(...batch);
    cursor = next;
  } while (cursor !== "0");
  return keys;
}

interface OldAccounts {
  accounts?: { id: string; name: string; email: string; salt: string; hash: string; createdAt: string }[];
  invites?: { code: string; createdAt: string; usedBy?: string; usedAt?: string }[];
  checkins?: Record<string, { coach: string; client: string }>;
}

export interface CopyReport {
  coaches: number;
  workspaces: { coach: string; clients: number; messages: number; skipped?: boolean }[];
  checkinLinks: number;
  files: number;
  missingFiles: number;
}

/** File names a workspace points at (voice notes, screenshots, check-in photos). */
function filesUsedBy(data: DB): string[] {
  const names = new Set<string>();
  const add = (url?: string) => {
    const m = url?.match(/\/api\/files\/([\w.-]+)$/);
    if (m) names.add(m[1]);
  };
  for (const m of data.messages ?? []) {
    add(m.audioUrl);
    add(m.imageUrl);
    for (const p of m.photos ?? []) names.add(p);
  }
  return [...names];
}

export async function copyFromUpstash(opts: { overwrite: boolean }): Promise<CopyReport> {
  const sql = db();
  const report: CopyReport = { coaches: 0, workspaces: [], checkinLinks: 0, files: 0, missingFiles: 0 };

  // 1. Accounts and invites.
  const rawAccounts = await redis<string | null>(["GET", `${PREFIX}:accounts`]);
  const old: OldAccounts = rawAccounts ? JSON.parse(rawAccounts) : {};
  for (const a of old.accounts ?? []) {
    if (!/^[\w-]+$/.test(a.id)) continue;
    // Each old account becomes its own team, run by that coach.
    await sql`insert into teams (id, name) values (${a.id}, ${a.name ?? ""}) on conflict (id) do nothing`;
    await sql`
      insert into coaches (id, role, name, email, password_hash, team_id, team_role, created_at)
      values (${a.id}, 'coach', ${a.name ?? ""}, ${a.email.toLowerCase()}, ${legacyPasswordHash(a.salt, a.hash)}, ${a.id}, 'admin', ${a.createdAt ?? new Date().toISOString()})
      on conflict (id) do nothing`;
    report.coaches++;
  }
  for (const i of old.invites ?? []) {
    await sql`
      insert into coach_invites (code, created_by, created_at, used_by, used_at)
      values (${i.code}, ${OWNER}, ${i.createdAt}, ${i.usedBy ?? null}, ${i.usedAt ?? null})
      on conflict (code) do nothing`;
  }

  // 2. Workspaces ("gainstalk:db" is the owner's, "gainstalk:db:<coach>" everyone else's).
  const fileOwner = new Map<string, string>();
  const dbKeys = (await keysMatching(`${PREFIX}:db*`)).filter((k) => k === `${PREFIX}:db` || k.startsWith(`${PREFIX}:db:`));
  for (const key of dbKeys) {
    const coach = key === `${PREFIX}:db` ? OWNER : key.slice(`${PREFIX}:db:`.length);
    const [known] = await sql`select 1 from teams where id = ${coach}`;
    if (!known) continue;
    const raw = await redis<string | null>(["GET", key]);
    if (!raw) continue;
    const data = JSON.parse(raw) as DB;
    for (const name of filesUsedBy(data)) fileOwner.set(name, coach);

    const existing = await loadWorkspace(coach);
    const hasData = !!existing && (existing.contacts.length > 0 || existing.messages.length > 0);
    if (hasData && !opts.overwrite) {
      report.workspaces.push({ coach, clients: data.contacts?.length ?? 0, messages: data.messages?.length ?? 0, skipped: true });
      continue;
    }
    await deleteWorkspace(coach);
    await saveWorkspace(coach, data, { checkVersion: false });
    report.workspaces.push({ coach, clients: data.contacts?.length ?? 0, messages: data.messages?.length ?? 0 });
  }

  // 3. Check-in links (only for clients whose coach exists).
  for (const [token, t] of Object.entries(old.checkins ?? {})) {
    const [known] = await sql`select 1 from teams where id = ${t.coach}`;
    if (!known) continue;
    await sql`
      insert into checkin_links (token, team_id, client_id) values (${token}, ${t.coach}, ${t.client})
      on conflict (token) do nothing`;
    report.checkinLinks++;
  }

  // 4. Files, into each coach's private folder.
  for (const key of await keysMatching(`${PREFIX}:upload:*`)) {
    const name = key.slice(`${PREFIX}:upload:`.length);
    if (!/^[\w.-]+$/.test(name)) continue;
    const b64 = await redis<string | null>(["GET", key]);
    if (!b64) {
      report.missingFiles++;
      continue;
    }
    await saveFile(fileOwner.get(name) ?? OWNER, name, Buffer.from(b64, "base64"));
    report.files++;
  }

  return report;
}
