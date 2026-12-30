import "server-only";
import crypto from "node:crypto";
import { deleteFiles, fileStorageReady } from "./db/files";
import { graphBase, graphVersion } from "./meta";
import { readDB, saveUpload, updateDB } from "./store";
import { runAsTeam } from "./team-context";
import { waRoute } from "./whatsapp";

/** What a photo without a caption is saved as; screens show the picture instead. */
export const PHOTO_TEXT = "[Photo]";

/** A photo in a client's chat that still has to be downloaded from Meta. */
export interface PhotoJob {
  /** The platform's id of the message it belongs to. */
  externalId: string;
  /** WhatsApp gives an id to ask for the file; Instagram gives the address. */
  mediaId?: string;
  url?: string;
}

const MAX_BYTES = 8 * 1024 * 1024;
const MAX_JOBS = 40; // per webhook call

/** Trust the bytes, not the label: only real JPEG, PNG and WebP files are kept. */
function imageType(b: Buffer): "jpg" | "png" | "webp" | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (b.length > 12 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "webp";
  return null;
}

async function download(url: string, token?: string): Promise<Buffer | null> {
  const res = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok || Number(res.headers.get("content-length") ?? 0) > MAX_BYTES) return null;
  const data = Buffer.from(await res.arrayBuffer());
  return data.length <= MAX_BYTES ? data : null;
}

/**
 * Download photos clients (or the coach) sent and attach them to their messages.
 * Runs after the webhook has answered. Jobs are only made for messages already
 * saved for a chosen client, so nobody else's photos are ever fetched.
 */
export async function savePhotos(team: string, jobs: PhotoJob[]): Promise<void> {
  if (!jobs.length || !fileStorageReady()) return;
  await runAsTeam(team, async () => {
    const wa = waRoute(await readDB());
    for (const job of jobs.slice(0, MAX_JOBS)) {
      try {
        let url = job.url;
        let token: string | undefined;
        if (job.mediaId) {
          if (!wa) continue;
          token = wa.token;
          const meta = await fetch(`${graphBase()}/${graphVersion()}/${encodeURIComponent(job.mediaId)}`, {
            headers: { Authorization: `Bearer ${token}` },
            cache: "no-store",
            signal: AbortSignal.timeout(15000),
          });
          url = ((await meta.json().catch(() => ({}))) as { url?: string }).url;
        }
        if (!url) continue;
        const data = await download(url, token);
        const type = data && imageType(data);
        if (!data || !type) continue;
        const name = `chat-${crypto.randomUUID()}.${type}`;
        await saveUpload(name, data);
        const attached = await updateDB((db) => {
          const m = db.messages.find((x) => x.externalId === job.externalId);
          if (!m || m.photos?.length) return false; // deleted meanwhile, or a repeat delivery
          m.photos = [name];
          if (/^\[(Photo, voice note|image|media)/.test(m.text)) m.text = PHOTO_TEXT;
          return true;
        });
        if (!attached) await deleteFiles(team, [name]);
      } catch (e) {
        console.error("[photos]", e instanceof Error ? e.message : e); // the message itself is already saved
      }
    }
  });
}
