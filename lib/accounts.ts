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
  /** They proved they own their email (a link we sent, or Google). */
  emailVerified: boolean;
  /** Logins started before this (ms) no longer work, e.g. after a password reset. */
  sessionsValidAfter: number | null;
  createdAt: string;
}

type MemberRow = {
  id: string; name: string; email: string | null; team_id: string; team_role: "admin" | "coach"; role: string;
  email_verified_at: Date | null; sessions_valid_after: Date | null; created_at: Date;
};
const MEMBER_COLUMNS = "id, name, email, team_id, team_role, role, email_verified_at, sessions_valid_after, created_at";

const toMember = (r: MemberRow): Member => ({
  id: r.id,
  name: r.name,
  email: r.email ?? "",
  teamId: r.team_id,
  teamRole: r.team_role,
  platformOwner: r.role === "owner",
  emailVerified: r.role === "owner" || !!r.email_verified_at,
  sessionsValidAfter: r.sessions_valid_after ? r.sessions_valid_after.getTime() : null,
  createdAt: r.created_at.toISOString(),
});

/** A person by id, or null if their account no longer exists (removed coaches lose access at once). */
export async function getMember(id: string): Promise<Member | null> {
  const [row] = await db()<MemberRow[]>`
    select ${db().unsafe(MEMBER_COLUMNS)} from coaches where id = ${id}`;
  return row ? toMember(row) : null;
}

/** Everyone on a team, admins first. */
export async function teamMembers(teamId: string): Promise<Member[]> {
  const rows = await db()<MemberRow[]>`
    select ${db().unsafe(MEMBER_COLUMNS)} from coaches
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
  /** The landing page visit they signed up from, for counting sign-ups per source. */
  visitId?: string;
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
    insert into coaches (id, role, name, email, password_hash, google_sub, team_id, team_role, email_verified_at, signup_visit_id)
    values (${id}, 'coach', ${name}, ${email}, ${p.passwordHash}, ${p.googleSub ?? null}, ${team}, ${teamId ? "coach" : "admin"},
            ${p.googleSub ? new Date() : null}, ${p.visitId && /^[a-z0-9-]{16,40}$/i.test(p.visitId) ? p.visitId : null})`;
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
export async function signUp(name: string, email: string, password: string, visitId?: string): Promise<Created> {
  if (!EMAIL.test(normEmail(email)) || email.length > 200) return { error: "Enter a valid email address." };
  const bad = checkPassword(password);
  if (bad) return { error: bad };
  const passwordHash = await hashPassword(password);
  return db().begin((tx) => insertPerson(tx, { name, email, passwordHash, visitId }, null));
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
export async function googleSignIn(g: GoogleProfile, inviteCode?: string, visitId?: string): Promise<Created & { isNew?: boolean }> {
  const email = normEmail(g.email);
  return db().begin(async (tx) => {
    const [known] = await tx<{ id: string; team_id: string }[]>`
      select id, team_id from coaches where google_sub = ${g.sub} or (email = ${email} and role = 'coach')
      order by google_sub = ${g.sub} desc limit 1`;
    if (known) {
      // Google has confirmed the email, so it counts as verified.
      await tx`
        update coaches set google_sub = coalesce(google_sub, ${g.sub}), email_verified_at = coalesce(email_verified_at, now())
        where id = ${known.id}`;
      return { id: known.id, teamId: known.team_id };
    }
    let teamId: string | null = null;
    if (inviteCode) {
      const invite = await takeInvite(tx, inviteCode);
      if ("error" in invite) return invite;
      teamId = invite.teamId;
    }
    const r = await insertPerson(tx, { name: g.name, email, passwordHash: null, googleSub: g.sub, visitId }, teamId);
    if (r.id && inviteCode) await tx`update coach_invites set used_by = ${r.id}, used_at = now() where code = ${inviteCode}`;
    return { ...r, isNew: true };
  });
}

/* ---------- Email links: reset password, verify email ---------- */

export type EmailPurpose = "reset_password" | "verify_email";

const hashToken = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

/** A one-time link token. Earlier unused links of the same kind stop working. */
export async function createEmailToken(coachId: string, purpose: EmailPurpose, minutes: number): Promise<string> {
  const token = randomToken(32);
  await db().begin(async (tx) => {
    await tx`update email_tokens set used_at = now() where coach_id = ${coachId} and purpose = ${purpose} and used_at is null`;
    await tx`
      insert into email_tokens (token_hash, coach_id, purpose, expires_at)
      values (${hashToken(token)}, ${coachId}, ${purpose}, now() + make_interval(mins => ${minutes}))`;
  });
  return token;
}

/** Use a link token once. Returns whose it was, or null if it's wrong, used or expired. */
export async function useEmailToken(token: string, purpose: EmailPurpose): Promise<string | null> {
  if (!/^[\w-]{20,100}$/.test(token)) return null;
  const [row] = await db()<{ coach_id: string }[]>`
    update email_tokens set used_at = now()
    where token_hash = ${hashToken(token)} and purpose = ${purpose} and used_at is null and expires_at > now()
    returning coach_id`;
  return row?.coach_id ?? null;
}

/** True if a reset link is still usable (for showing the form), without using it up. */
export async function emailTokenValid(token: string, purpose: EmailPurpose): Promise<boolean> {
  if (!/^[\w-]{20,100}$/.test(token)) return false;
  const [row] = await db()`
    select 1 from email_tokens where token_hash = ${hashToken(token)} and purpose = ${purpose} and used_at is null and expires_at > now()`;
  return !!row;
}

/** Someone who can get a password reset email (not the owner, who uses APP_PASSWORD). */
export async function personByEmail(email: string): Promise<{ id: string; name: string; email: string } | null> {
  const [row] = await db()<{ id: string; name: string; email: string }[]>`
    select id, name, email from coaches where email = ${normEmail(email)} and role = 'coach'`;
  return row ?? null;
}

/**
 * Set a new password. Every existing login for this person stops working, and
 * their email counts as verified (they just used a link sent to it).
 */
export async function setPassword(coachId: string, password: string): Promise<{ error?: string; signedOutBefore?: number }> {
  const bad = checkPassword(password);
  if (bad) return { error: bad };
  const hash = await hashPassword(password);
  const cutoff = new Date();
  await db()`
    update coaches set password_hash = ${hash}, sessions_valid_after = ${cutoff}, email_verified_at = coalesce(email_verified_at, now())
    where id = ${coachId}`;
  return { signedOutBefore: cutoff.getTime() };
}

export async function markEmailVerified(coachId: string): Promise<void> {
  await db()`update coaches set email_verified_at = coalesce(email_verified_at, now()) where id = ${coachId}`;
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

/* ---------- Profile ---------- */

/** How this person signs in: a password, Google, or both. */
export async function signInMethods(coachId: string): Promise<{ password: boolean; google: boolean }> {
  const [row] = await db()<{ password_hash: string | null; google_sub: string | null }[]>`
    select password_hash, google_sub from coaches where id = ${coachId}`;
  return { password: Boolean(row?.password_hash), google: Boolean(row?.google_sub) };
}

export async function updateName(coachId: string, name: string): Promise<{ error?: string }> {
  const clean = name.trim().replace(/\s+/g, " ");
  if (!clean) return { error: "Enter your name." };
  if (clean.length > 80) return { error: "That name is too long." };
  await db()`update coaches set name = ${clean} where id = ${coachId} and role = 'coach'`;
  return {};
}

/**
 * Change (or, for someone who only used Google, add) a password. The current password is
 * required when there is one. Every other login stops working; the caller re-issues this one.
 */
export async function changePassword(coachId: string, current: string, next: string): Promise<{ error?: string; wrongCurrent?: boolean }> {
  const [row] = await db()<{ password_hash: string | null }[]>`
    select password_hash from coaches where id = ${coachId} and role = 'coach'`;
  if (!row) return { error: "This account can't change its password here." };
  if (row.password_hash && !(await passwordMatches(current, row.password_hash))) {
    return { error: "Your current password isn't right.", wrongCurrent: true };
  }
  const r = await setPassword(coachId, next);
  return r.error ? { error: r.error } : {};
}

/**
 * Delete this person's account. A coach on someone's team is taken off it (their clients go
 * back to the admin, messages kept). A team admin with no other coaches deletes the whole
 * team: clients, messages, notes, check-in links and the Instagram connection.
 */
export async function deleteAccount(member: Member): Promise<{ error?: string; teamId?: string }> {
  if (member.platformOwner) return { error: "The GainsTalk owner account can't be deleted." };
  if (member.teamRole === "coach") {
    const ok = await removeMember(member.teamId, member.id);
    return ok ? {} : { error: "Couldn't delete the account. Try again." };
  }
  const others = await db()<{ n: number }[]>`
    select count(*)::int as n from coaches where team_id = ${member.teamId} and id <> ${member.id}`;
  if ((others[0]?.n ?? 0) > 0) {
    return { error: "Remove the other coaches on your team first (Your team page), then delete your account." };
  }
  // Every team table, the coach and their tokens go with the team (on delete cascade).
  await db()`delete from teams where id = ${member.teamId}`;
  return { teamId: member.teamId };
}

/** Which team a WhatsApp number belongs to (webhooks carry the number's id, or the account's id). */
export async function teamForWhatsApp(phoneNumberId: string | undefined, wabaId?: string): Promise<string> {
  if (!phoneNumberId && !wabaId) return OWNER;
  const [row] = await db()<{ team_id: string }[]>`
    select team_id from whatsapp_connections
    where phone_number_id = ${phoneNumberId ?? ""} or waba_id = ${wabaId ?? ""}
    order by (phone_number_id = ${phoneNumberId ?? ""}) desc limit 1`;
  return row?.team_id ?? OWNER;
}
