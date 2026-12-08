import "server-only";
import type { Access, DB } from "./types";
import { clearSampleData, removeDuplicateReplies, seedDB } from "./seed";
import { setTimeZone } from "./util";
import { OWNER, contextTeam } from "./team-context";
import { SESSION_COOKIE, readSession, sessionIssuedAt } from "./auth";
import { SaveConflict, deleteWorkspace, forgetSnapshot, hideFromCoach, loadWorkspace, saveWorkspace } from "./db/workspace";
import { getMember, type Member } from "./accounts";
import { readFile, saveFile } from "./db/files";

/**
 * The app's data, one workspace per team, stored in Supabase Postgres.
 * Code reads a team's data with readDB(), or changes it with updateDB(fn).
 *
 * Who sees what: the team admin sees and changes everything. A team coach gets a
 * copy with only their clients (or all clients, view only, if the team allows it),
 * and a save from them is refused if it touches anything that isn't theirs.
 * Tables and security rules: supabase/migrations/0001_initial_schema.sql.
 */

/** Tag a loaded workspace with its team and viewer (not saved). */
function tag(data: DB, team: string, access?: Access): DB {
  Object.defineProperty(data, "teamId", { value: team, enumerable: false, configurable: true, writable: true });
  if (access) Object.defineProperty(data, "access", { value: access, enumerable: false, configurable: true, writable: true });
  return data;
}

/**
 * The person signed in on this request, or null if no one is. If the login cookie
 * belongs to an account that no longer exists (a removed coach), they're sent to
 * the login page at once and never fall through to anyone else's data.
 */
export async function currentMember(): Promise<Member | null> {
  const login = await signedInLogin();
  if (!login) return null;
  const member = await getMember(login.id);
  if (!member) {
    const { redirect } = await import("next/navigation");
    redirect("/login?error=gone");
    return null;
  }
  // A login from before a password reset doesn't count any more.
  if (member.sessionsValidAfter && login.issuedAt < member.sessionsValidAfter) {
    const { redirect } = await import("next/navigation");
    redirect("/login?error=signed-out");
  }
  return member;
}

/**
 * The team this request is for: set explicitly (webhooks, check-in links), else the
 * signed-in person's team. Requests with neither (public pages, Meta's webhooks for
 * the original account) use the owner's team.
 */
export async function currentTeamId(): Promise<string> {
  const set = contextTeam();
  if (set) return set;
  return (await currentMember())?.teamId ?? OWNER;
}

/** True when the signed-in person runs their team (or no one is signed in and code runs for the team). */
export async function isTeamAdmin(): Promise<boolean> {
  if (contextTeam()) return true;
  return (await currentMember())?.teamRole === "admin";
}

/** What the person on this request may see and change in a team's data. */
async function accessFor(team: string, data: DB): Promise<Access> {
  const member = contextTeam() ? null : await currentMember();
  if (!member || member.teamId !== team || member.teamRole === "admin") {
    return { memberId: member?.id ?? null, role: "admin", name: member?.name || data.settings.coachName, editableClients: null };
  }
  const mine = new Set(data.contacts.filter((c) => c.coachId === member.id).map((c) => c.id));
  return { memberId: member.id, role: "coach", name: member.name, editableClients: mine };
}

/** The login cookie on this request: whose it is and when it was issued, or null. */
async function signedInLogin(): Promise<{ id: string; issuedAt: number } | null> {
  try {
    const { cookies } = await import("next/headers");
    const token = (await cookies()).get(SESSION_COOKIE)?.value;
    const id = await readSession(token);
    return id && token ? { id, issuedAt: sessionIssuedAt(token) } : null;
  } catch {
    return null;
  }
}

/** The person id from the login cookie only, or null. */
export async function signedInCoach(): Promise<string | null> {
  return (await signedInLogin())?.id ?? null;
}

/** True only when the GainsTalk owner is signed in (never true for logged-out visitors). */
export async function ownerSignedIn(): Promise<boolean> {
  return (await signedInCoach()) === OWNER;
}

/** True when a signed-in team admin is on this request (never true for logged-out visitors). */
export async function adminSignedIn(): Promise<boolean> {
  return (await currentMember())?.teamRole === "admin";
}

export async function readDB(team?: string): Promise<DB> {
  const who = team ?? (await currentTeamId());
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

  const access = await accessFor(who, data);
  tag(data, who, access);
  if (access.role === "coach") {
    hideFromCoach(data, data.settings.team?.coachesSeeAllClients ? null : access.editableClients);
  }
  return data;
}

function coachLimits(data: DB) {
  const a = data.access;
  return a?.role === "coach" && a.editableClients ? { editableClients: a.editableClients } : undefined;
}

/**
 * Just the clients this person works on, for to-do screens (Today, Wins). A team
 * coach who may look at every client still only gets their own work here.
 * A read-only copy: don't save it.
 */
export function myWork(data: DB): DB {
  const set = data.access?.editableClients;
  if (!set) return data;
  const mine = <T extends { clientId?: string }>(xs: T[]) => xs.filter((x) => !!x.clientId && set.has(x.clientId));
  const copy = {
    ...data,
    contacts: data.contacts.filter((c) => set.has(c.id)),
    messages: mine(data.messages),
    promises: mine(data.promises),
    wins: mine(data.wins),
    pending: [],
  } as DB;
  return tag(copy, data.teamId ?? OWNER, data.access);
}

/** Can the person who loaded this data reply to and change this client? */
export function canEdit(data: DB, clientId: string): boolean {
  const set = data.access?.editableClients;
  return !set || set.has(clientId);
}

/** Save a workspace loaded with readDB. Only rows that changed are written. */
export async function writeDB(data: DB): Promise<void> {
  const team = data.teamId ?? (await currentTeamId());
  await saveWorkspace(team, data, { checkVersion: false, coach: coachLimits(data) });
}

const MAX_SAVE_ATTEMPTS = 10;

/**
 * Read, change, save. If someone else saved in between (a webhook arriving
 * while the coach taps Send), load fresh data and run the change again.
 */
export async function updateDB<T>(fn: (data: DB) => T, team?: string): Promise<T> {
  const who = team ?? (await currentTeamId());
  for (let attempt = 1; ; attempt++) {
    const data = await readDB(who);
    const out = fn(data);
    try {
      await saveWorkspace(who, data, { checkVersion: true, coach: coachLimits(data) });
      return out;
    } catch (err) {
      if (!(err instanceof SaveConflict) || attempt >= MAX_SAVE_ATTEMPTS) throw err;
      // Random wait so racing requests don't collide again on the next try.
      await new Promise((r) => setTimeout(r, 25 * attempt + Math.random() * 60 * attempt));
    }
  }
}

/** "Start over": clear the team's workspace and begin fresh (team admin only). */
export async function resetDB(): Promise<DB> {
  if (!(await isTeamAdmin())) throw new Error("Only the team admin can start over.");
  const coach = await currentTeamId();
  await deleteWorkspace(coach);
  const data = tag(seedDB(), coach);
  forgetSnapshot(data);
  await saveWorkspace(coach, data, { checkVersion: false });
  return data;
}

/* ---------- Files (voice notes, check-in photos) ---------- */

/** Save a file to a team's private folder (defaults to the current team). */
export async function saveUpload(name: string, data: Buffer, team?: string): Promise<void> {
  await saveFile(team ?? (await currentTeamId()), name, data);
}

/** Read a file from the signed-in person's team folder. Other teams' files are never returned. */
export async function readUpload(name: string): Promise<Buffer | null> {
  const member = await currentMember();
  return member ? readFile(member.teamId, name) : null;
}
