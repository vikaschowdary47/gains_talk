import "server-only";
import crypto from "node:crypto";
import { promisify } from "node:util";
import { OWNER } from "./team-context";
import { db, type Tx } from "./db/client";

/**
 * People, teams, invite links, check-in links and the Instagram -> team lookup.
 * Tables: coaches (people), teams, coach_invites, checkin_links, instagram_connections, login_attempts.
 */

const scrypt = promisify(crypto.scrypt) as (pw: string, salt: string, len: number) => Promise<Buffer>;

export interface Account {
  id: string;
  name: string;
  email: string;
  createdAt: string;
}

export interface Invite {
  code: string;
  createdAt: string;
  usedBy?: string;
  usedAt?: string;
}

const normEmail = (e: string) => e.trim().toLowerCase();
const randomToken = (bytes: number) => crypto.randomBytes(bytes).toString("base64url");
const iso = (d: Date | null) => (d ? d.toISOString() : undefined);

/* ---------- Passwords (scrypt) ---------- */

/** Stored as "scrypt$<salt>$<hash>". */
async function hashPassword(password: string, salt = randomToken(16)): Promise<string> {
  return `scrypt$${salt}$${(await scrypt(password, salt, 32)).toString("hex")}`;
}

async function passwordMatches(password: string, stored: string | null): Promise<boolean> {
  const [kind, salt, hash] = (stored ?? "").split("$");
  if (kind !== "scrypt" || !salt || !hash) return false;
  const actual = (await hashPassword(password, salt)).split("$")[2];
  return actual.length === hash.length && crypto.timingSafeEqual(Buffer.from(actual), Buffer.from(hash));
}

/** For copying accounts from the old store, which kept salt and hash separately. */
export function legacyPasswordHash(salt: string, hash: string): string {
  return `scrypt$${salt}$${hash}`;
}

/* ---------- People and teams ---------- */

/** A signed-in person: who they are, which team they're on, and their role there. */
export interface Member {
  id: string;
  name: string;
  email: string;
  teamId: string;
  teamRole: "admin" | "coach";
  /** The GainsTalk owner (signs in with APP_PASSWORD). */
  platformOwner: boolean;
  createdAt: string;
}

type MemberRow = { id: string; name: string; email: string | null; team_id: string; team_role: "admin" | "coach"; role: string; created_at: Date };

const toMember = (r: MemberRow): Member => ({
  id: r.id,
  name: r.name,
  email: r.email ?? "",
  teamId: r.team_id,
  teamRole: r.team_role,
  platformOwner: r.role === "owner",
  createdAt: r.created_at.toISOString(),
});

/** A person by id, or null if their account no longer exists (removed coaches lose access at once). */
export async function getMember(id: string): Promise<Member | null> {
  const [row] = await db()<MemberRow[]>`
    select id, name, email, team_id, team_role, role, created_at from coaches where id = ${id}`;
  return row ? toMember(row) : null;
}

/** Everyone on a team, admins first. */
export async function teamMembers(teamId: string): Promise<Member[]> {
  const rows = await db()<MemberRow[]>`
    select id, name, email, team_id, team_role, role, created_at from coaches
    where team_id = ${teamId} order by team_role = 'admin' desc, created_at`;
  return rows.map(toMember);
}

/** All accounts (teams) on GainsTalk, for the owner's list. */
export async function listAccounts(): Promise<Account[]> {
  const rows = await db()<{ id: string; name: string; email: string; created_at: Date }[]>`
    select id, name, email, created_at from coaches
    where role = 'coach' and team_role = 'admin' order by created_at`;
  return rows.map((r) => ({ id: r.id, name: r.name, email: r.email, createdAt: r.created_at.toISOString() }));
}

/** The person id for an email and password, or null. */
export async function checkLogin(email: string, password: string): Promise<string | null> {
  const [row] = await db()<{ id: string; password_hash: string | null }[]>`
    select id, password_hash from coaches where email = ${normEmail(email)} and role = 'coach'`;
  // Hash even when the email is unknown, so response time doesn't reveal which emails exist.
  const ok = await passwordMatches(password, row?.password_hash ?? "scrypt$x$00");
  return row && ok ? row.id : null;
}

/**
 * Take a coach off a team. Their clients go back to the team admin, with every
 * message kept, so the next coach picks up where they left off.
 */
export async function removeMember(teamId: string, memberId: string): Promise<boolean> {
  return db().begin(async (tx) => {
    const [m] = await tx`select 1 from coaches where id = ${memberId} and team_id = ${teamId} and team_role = 'coach'`;
    if (!m) return false;
    await tx`
      update clients set assigned_coach_id = null, data = data - 'coachId', updated_at = now()
      where team_id = ${teamId} and assigned_coach_id = ${memberId}`;
    await tx`update workspaces set version = version + 1, updated_at = now() where team_id = ${teamId}`;
    await tx`delete from coaches where id = ${memberId}`;
    return true;
  });
}

/* ---------- Invites ---------- */

export interface InviteDetails {
  open: boolean;
  /** Set when the invite adds a coach to an existing team. */
  teamId?: string;
  teamName?: string;
}

/** An invite for a new account (no team) or for joining a team as a coach. */
export async function createInvite(createdBy: string, teamId: string | null): Promise<Invite> {
  const code = randomToken(12);
  const [row] = await db()<{ created_at: Date }[]>`
    insert into coach_invites (code, created_by, team_id) values (${code}, ${createdBy}, ${teamId}) returning created_at`;
  return { code, createdAt: row.created_at.toISOString() };
}

/** Invites for new accounts (teamId null) or for one team. */
export async function listInvites(teamId: string | null): Promise<Invite[]> {
  const rows = await db()<{ code: string; created_at: Date; used_by: string | null; used_at: Date | null }[]>`
    select code, created_at, used_by, used_at from coach_invites
    where ${teamId === null ? db()`team_id is null` : db()`team_id = ${teamId}`}
    order by created_at desc limit 200`;
  return rows.map((r) => ({ code: r.code, createdAt: r.created_at.toISOString(), usedBy: r.used_by ?? undefined, usedAt: iso(r.used_at) }));
}

export async function inviteDetails(code: string): Promise<InviteDetails> {
  const [row] = await db()<{ used_by: string | null; team_id: string | null; team_name: string | null; admin_name: string | null }[]>`
    select i.used_by, i.team_id, t.name as team_name,
      (select name from coaches c where c.team_id = i.team_id and c.team_role = 'admin' order by created_at limit 1) as admin_name
    from coach_invites i left join teams t on t.id = i.team_id
    where i.code = ${code}`;
  if (!row || row.used_by) return { open: false };
  return { open: true, teamId: row.team_id ?? undefined, teamName: row.team_id ? row.team_name || row.admin_name || "your team" : undefined };
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function checkPassword(password: string): string | undefined {
  if (password.length < 8) return "Use a password with at least 8 characters.";
  if (password.length > 200) return "That password is too long.";
  return undefined;
}

export interface NewPerson {
  name: string;
  email: string;
  /** scrypt hash, or null for someone who only signs in with Google. */
  passwordHash: string | null;
  googleSub?: string;
}

export interface Created {
  id?: string;
  /** The team they belong to. Equal to id when they got a new account of their own. */
  teamId?: string;
  error?: string;
}

/**
 * Add a person inside an open transaction: to an existing team as a coach, or
 * (teamId null) with a new account and team of their own that they run.
 */
async function insertPerson(tx: Tx, p: NewPerson, teamId: string | null): Promise<Created> {
  const email = normEmail(p.email);
  const [taken] = await tx`select 1 from coaches where email = ${email}`;
  if (taken) return { error: "An account with this email already exists. Log in instead." };
  const id = `c_${randomToken(9).replace(/[^A-Za-z0-9]/g, "")}`;
  const name = p.name.trim().slice(0, 80) || email.split("@")[0];
  const team = teamId ?? id;
  if (!teamId) await tx`insert into teams (id, name) values (${team}, ${name})`;
  await tx`
    insert into coaches (id, role, name, email, password_hash, google_sub, team_id, team_role)
    values (${id}, 'coach', ${name}, ${email}, ${p.passwordHash}, ${p.googleSub ?? null}, ${team}, ${teamId ? "coach" : "admin"})`;
  return { id, teamId: team };
}

/** Use up an invite inside a transaction. Returns the team it adds people to (null = new account), or an error. */
async function takeInvite(tx: Tx, code: string): Promise<{ teamId: string | null } | { error: string }> {
  const [invite] = await tx<{ used_by: string | null; team_id: string | null }[]>`
    select used_by, team_id from coach_invites where code = ${code} for update`;
  if (!invite || invite.used_by) return { error: "This invite link has already been used or doesn't exist. Ask for a new one." };
  return { teamId: invite.team_id };
}

/**
 * Create a person from an unused invite. A team invite adds them to that team as
 * a coach; any other invite gives them a new account (a team they run).
 */
export async function redeemInvite(code: string, name: string, email: string, password: string): Promise<Created> {
  if (!EMAIL.test(normEmail(email)) || email.length > 200) return { error: "Enter a valid email address." };
  const bad = checkPassword(password);
  if (bad) return { error: bad };
  const passwordHash = await hashPassword(password);
  return db().begin(async (tx) => {
    const invite = await takeInvite(tx, code);
    if ("error" in invite) return invite;
    const r = await insertPerson(tx, { name, email, passwordHash }, invite.teamId);
    if (r.id) await tx`update coach_invites set used_by = ${r.id}, used_at = now() where code = ${code}`;
    return r;
  });
}

/** Anyone can create their own account (and team) with email and password. */
export async function signUp(name: string, email: string, password: string): Promise<Created> {
  if (!EMAIL.test(normEmail(email)) || email.length > 200) return { error: "Enter a valid email address." };
  const bad = checkPassword(password);
  if (bad) return { error: bad };
  const passwordHash = await hashPassword(password);
  return db().begin((tx) => insertPerson(tx, { name, email, passwordHash }, null));
}

export interface GoogleProfile {
  sub: string;
  email: string;
  name: string;
}

/**
 * Sign in with Google. Finds the person by their Google id, then by email (Google
 * has confirmed they own it), linking the two. Someone new gets an account: on the
 * invite's team when they came from an invite link, otherwise their own.
 */
export async function googleSignIn(g: GoogleProfile, inviteCode?: string): Promise<Created & { isNew?: boolean }> {
  const email = normEmail(g.email);
  return db().begin(async (tx) => {
    const [known] = await tx<{ id: string; team_id: string }[]>`
      select id, team_id from coaches where google_sub = ${g.sub} or (email = ${email} and role = 'coach')
      order by google_sub = ${g.sub} desc limit 1`;
    if (known) {
      await tx`update coaches set google_sub = ${g.sub} where id = ${known.id} and google_sub is null`;
      return { id: known.id, teamId: known.team_id };
    }
    let teamId: string | null = null;
    if (inviteCode) {
      const invite = await takeInvite(tx, inviteCode);
      if ("error" in invite) return invite;
      teamId = invite.teamId;
    }
    const r = await insertPerson(tx, { name: g.name, email, passwordHash: null, googleSub: g.sub }, teamId);
    if (r.id && inviteCode) await tx`update coach_invites set used_by = ${r.id}, used_at = now() where code = ${inviteCode}`;
    return { ...r, isNew: true };
  });
}

/* ---------- Sign-in throttling ---------- */

const WINDOW_MINUTES = 15;
const MAX_FAILS_PER_EMAIL = 8;
const MAX_FAILS_PER_IP = 30;

/** True when there have been too many failed sign-ins for this email or network address lately. */
export async function tooManyLoginAttempts(email: string, ip: string): Promise<boolean> {
  const [row] = await db()<{ by_email: number; by_ip: number }[]>`
    select
      count(*) filter (where email = ${normEmail(email)})::int as by_email,
      count(*) filter (where ip = ${ip})::int as by_ip
    from login_attempts
    where not succeeded and at > now() - make_interval(mins => ${WINDOW_MINUTES})
      and (email = ${normEmail(email)} or ip = ${ip})`;
  return row.by_email >= MAX_FAILS_PER_EMAIL || row.by_ip >= MAX_FAILS_PER_IP;
}

export async function recordLoginAttempt(email: string, ip: string, succeeded: boolean): Promise<void> {
  const sql = db();
  await sql`insert into login_attempts (email, ip, succeeded) values (${normEmail(email).slice(0, 200)}, ${ip.slice(0, 64)}, ${succeeded})`;
  // Keep the table small.
  if (Math.random() < 0.02) await sql`delete from login_attempts where at < now() - interval '2 days'`;
}

/* ---------- Instagram account -> coach ---------- */

/** Which team connected this Instagram account. Unknown accounts belong to the owner. */
export async function teamForInstagram(instagramUserId: string | undefined): Promise<string> {
  if (!instagramUserId) return OWNER;
  const [row] = await db()<{ team_id: string }[]>`
    select team_id from instagram_connections where instagram_user_id = ${instagramUserId}`;
  return row?.team_id ?? OWNER;
}

/* ---------- Check-in links ---------- */

export async function checkinTarget(token: string): Promise<{ team: string; client: string } | undefined> {
  if (!/^[\w-]{6,64}$/.test(token)) return undefined;
  const [row] = await db()<{ team_id: string; client_id: string }[]>`
    select team_id, client_id from checkin_links where token = ${token}`;
  return row ? { team: row.team_id, client: row.client_id } : undefined;
}

export async function newCheckinToken(teamId: string, clientId: string): Promise<string> {
  const token = randomToken(12);
  await db()`insert into checkin_links (token, team_id, client_id) values (${token}, ${teamId}, ${clientId})`;
  return token;
}
