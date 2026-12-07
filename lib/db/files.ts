import "server-only";
import fs from "node:fs";
import path from "node:path";

/**
 * Voice notes and check-in photos, kept in a private Supabase Storage bucket
 * ("uploads"). Each file sits under its coach's folder (<coach>/<name>), and the
 * app only ever reads the signed-in coach's folder.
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
  return storageConfig() !== null;
}

const SAFE_PART = /^[\w-]+$/;
const SAFE_NAME = /^[\w.-]+$/;

function objectPath(coachId: string, name: string): string {
  if (!SAFE_PART.test(coachId) || !SAFE_NAME.test(name) || name.includes("..")) throw new Error("Bad file name");
  return `${coachId}/${name}`;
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

export async function saveFile(coachId: string, name: string, data: Buffer): Promise<void> {
  const key = objectPath(coachId, name);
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

export async function readFile(coachId: string, name: string): Promise<Buffer | null> {
  let key: string;
  try {
    key = objectPath(coachId, name);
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
