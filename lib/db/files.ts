import "server-only";
import fs from "node:fs";
import path from "node:path";

/**
 * Voice notes and check-in photos, kept in a private Supabase Storage bucket
 * ("uploads"). Each file sits under its team's folder (<team>/<name>), and the
 * app only ever reads the signed-in team's folder.
 *
 * Needs SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SECRET_KEY.
 * The secret key bypasses all security rules, so it is server-only and lives in
 * Vercel's environment variables, never in the browser or in chat.
 *
 * During local development without those, files go to ./data/uploads instead.
 */

const BUCKET = "uploads";

function storageConfig(): { url: string; key: string } | null {
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/$/, "");
  const key = (process.env.SUPABASE_SECRET_KEY || "").trim();
  return url && key ? { url, key } : null;
}

export function fileStorageReady(): boolean {
  return storageConfig() !== null || Boolean(process.env.ALLOW_LOCAL_FILES);
}

const SAFE_PART = /^[\w-]+$/;
const SAFE_NAME = /^[\w.-]+$/;

function objectPath(teamId: string, name: string): string {
  if (!SAFE_PART.test(teamId) || !SAFE_NAME.test(name) || name.includes("..")) throw new Error("Bad file name");
  return `${teamId}/${name}`;
}

const CONTENT_TYPES: Record<string, string> = {
  webm: "audio/webm",
  m4a: "audio/mp4",
  ogg: "audio/ogg",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

export function contentTypeFor(name: string): string {
  return CONTENT_TYPES[name.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream";
}

function localDir(): string {
  if (process.env.VERCEL || (process.env.NODE_ENV === "production" && !process.env.ALLOW_LOCAL_FILES)) {
    throw new Error("File storage isn't set up. Add SUPABASE_URL and SUPABASE_SECRET_KEY (see SETUP.md).");
  }
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.DATA_DIR || "data", "uploads");
}

export async function saveFile(teamId: string, name: string, data: Buffer): Promise<void> {
  const key = objectPath(teamId, name);
  const cfg = storageConfig();
  if (!cfg) {
    const file = path.join(/*turbopackIgnore: true*/ localDir(), key);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, data);
    return;
  }
  const res = await fetch(`${cfg.url}/storage/v1/object/${BUCKET}/${key}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.key}`,
      apikey: cfg.key,
      "Content-Type": contentTypeFor(name),
      "x-upsert": "true",
    },
    body: new Uint8Array(data),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Couldn't save the file (${res.status}).`);
}

export async function readFile(teamId: string, name: string): Promise<Buffer | null> {
  let key: string;
  try {
    key = objectPath(teamId, name);
  } catch {
    return null;
  }
  const cfg = storageConfig();
  if (!cfg) {
    const file = path.join(/*turbopackIgnore: true*/ localDir(), key);
    return fs.existsSync(file) ? fs.readFileSync(file) : null;
  }
  const res = await fetch(`${cfg.url}/storage/v1/object/authenticated/${BUCKET}/${key}`, {
    headers: { Authorization: `Bearer ${cfg.key}`, apikey: cfg.key },
    cache: "no-store",
  });
  if (res.status === 400 || res.status === 404) return null;
  if (!res.ok) throw new Error(`Couldn't read the file (${res.status}).`);
  return Buffer.from(await res.arrayBuffer());
}

/** Delete some of a team's files (their message or client was deleted). Best effort. */
export async function deleteFiles(teamId: string, names: string[]): Promise<void> {
  const keys = names.flatMap((n) => {
    try {
      return [objectPath(teamId, n)];
    } catch {
      return [];
    }
  });
  if (!keys.length) return;
  const cfg = storageConfig();
  try {
    if (!cfg) {
      for (const k of keys) fs.rmSync(path.join(/*turbopackIgnore: true*/ localDir(), k), { force: true });
      return;
    }
    for (let i = 0; i < keys.length; i += 500) {
      await fetch(`${cfg.url}/storage/v1/object/${BUCKET}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${cfg.key}`, apikey: cfg.key, "Content-Type": "application/json" },
        body: JSON.stringify({ prefixes: keys.slice(i, i + 500) }),
        cache: "no-store",
      });
    }
  } catch (e) {
    console.error("[files] delete failed", e instanceof Error ? e.message : e);
  }
}

/** Delete every file in a team's folder (used when an account is deleted). Best effort. */
export async function deleteTeamFiles(teamId: string): Promise<void> {
  if (!SAFE_PART.test(teamId)) return;
  const cfg = storageConfig();
  if (!cfg) {
    try {
      fs.rmSync(path.join(/*turbopackIgnore: true*/ localDir(), teamId), { recursive: true, force: true });
    } catch {
      /* nothing stored locally */
    }
    return;
  }
  const headers = { Authorization: `Bearer ${cfg.key}`, apikey: cfg.key, "Content-Type": "application/json" };
  for (let round = 0; round < 20; round++) {
    const list = await fetch(`${cfg.url}/storage/v1/object/list/${BUCKET}`, {
      method: "POST",
      headers,
      body: JSON.stringify({ prefix: `${teamId}/`, limit: 1000, offset: 0 }),
      cache: "no-store",
    });
    if (!list.ok) return;
    const names = ((await list.json()) as { name: string }[]).map((f) => `${teamId}/${f.name}`);
    if (names.length === 0) return;
    const del = await fetch(`${cfg.url}/storage/v1/object/${BUCKET}`, {
      method: "DELETE",
      headers,
      body: JSON.stringify({ prefixes: names }),
      cache: "no-store",
    });
    if (!del.ok) return;
  }
}
