import "server-only";
import type { DB } from "./types";
import { clearSampleData, removeDuplicateReplies, seedDB } from "./seed";
import { setTimeZone } from "./util";
import { OWNER, contextCoach } from "./coach-context";
import { SESSION_COOKIE, readSession } from "./auth";
import { SaveConflict, deleteWorkspace, forgetSnapshot, loadWorkspace, saveWorkspace } from "./db/workspace";
import { readFile, saveFile } from "./db/files";

/**
 * The app's data, one workspace per coach, stored in Supabase Postgres.
 * Code reads a coach's data with readDB(), or changes it with updateDB(fn).
 * Tables and security rules: supabase/migrations/0001_initial_schema.sql.
 */

/** Tag a loaded workspace with its coach (not saved). */
function tag(data: DB, coach: string): DB {
  Object.defineProperty(data, "coachId", { value: coach, enumerable: false, configurable: true, writable: true });
  return data;
}

/**
 * The coach this request is for: set explicitly (webhooks, check-in links), else from the login cookie.
 * Requests with neither (public pages, Meta's webhooks for the original account) use the owner.
 */
export async function currentCoachId(): Promise<string> {
  const set = contextCoach();
  if (set) return set;
  try {
    const { cookies } = await import("next/headers");
    const jar = await cookies();
    const coach = await readSession(jar.get(SESSION_COOKIE)?.value);
    if (coach) return coach;
  } catch {
    // Not inside a request (scripts, some background work).
  }
  return OWNER;
}

/** The coach signed in on this request, from the login cookie only, or null. */
export async function signedInCoach(): Promise<string | null> {
  try {
    const { cookies } = await import("next/headers");
    return await readSession((await cookies()).get(SESSION_COOKIE)?.value);
  } catch {
    return null;
  }
}

/** True only when the owner is signed in (never true for logged-out visitors). */
export async function ownerSignedIn(): Promise<boolean> {
  return (await signedInCoach()) === OWNER;
}

export async function readDB(coach?: string): Promise<DB> {
  const who = coach ?? (await currentCoachId());
  let data = await loadWorkspace(who);
  if (!data) {
    data = tag(seedDB(), who);
    try {
      await saveWorkspace(who, data, { checkVersion: false });
    } catch (err) {
      // Two requests created the workspace at the same moment: use the one that won.
      const winner = (err as { code?: string }).code === "23505" ? await loadWorkspace(who) : null;
      if (!winner) throw err;
      data = winner;
    }
  }
  tag(data, who);
  const cleaned = clearSampleData(data);
  if (removeDuplicateReplies(data) || cleaned) await saveWorkspace(who, data, { checkVersion: false });
  setTimeZone(data.settings.timeZone);
  return data;
}

/** Save a workspace loaded with readDB. Only rows that changed are written. */
export async function writeDB(data: DB): Promise<void> {
  const coach = data.coachId ?? (await currentCoachId());
  await saveWorkspace(coach, data, { checkVersion: false });
}

const MAX_SAVE_ATTEMPTS = 10;

/**
 * Read, change, save. If someone else saved in between (a webhook arriving
 * while the coach taps Send), load fresh data and run the change again.
 */
export async function updateDB<T>(fn: (data: DB) => T, coach?: string): Promise<T> {
  const who = coach ?? (await currentCoachId());
  for (let attempt = 1; ; attempt++) {
    const data = await readDB(who);
    const out = fn(data);
    try {
      await saveWorkspace(who, data, { checkVersion: true });
      return out;
    } catch (err) {
      if (!(err instanceof SaveConflict) || attempt >= MAX_SAVE_ATTEMPTS) throw err;
      // Random wait so racing requests don't collide again on the next try.
      await new Promise((r) => setTimeout(r, 25 * attempt + Math.random() * 60 * attempt));
    }
  }
}

/** "Start over": clear the signed-in coach's workspace and begin fresh. */
export async function resetDB(): Promise<DB> {
  const coach = await currentCoachId();
  await deleteWorkspace(coach);
  const data = tag(seedDB(), coach);
  forgetSnapshot(data);
  await saveWorkspace(coach, data, { checkVersion: false });
  return data;
}

/* ---------- Files (voice notes, check-in photos) ---------- */

/** Save a file to a coach's private folder (defaults to the current coach). */
export async function saveUpload(name: string, data: Buffer, coach?: string): Promise<void> {
  await saveFile(coach ?? (await currentCoachId()), name, data);
}

/** Read a file from the signed-in coach's folder. Other coaches' files are never returned. */
export async function readUpload(name: string): Promise<Buffer | null> {
  const coach = await signedInCoach();
  return coach ? readFile(coach, name) : null;
}
