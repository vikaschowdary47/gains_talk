import "server-only";
import crypto from "node:crypto";
import { promisify } from "node:util";
import { OWNER } from "./coach-context";
import { db } from "./db/client";

/**
 * Coach accounts, invite links, check-in links and the Instagram -> coach lookup.
 * Tables: coaches, coach_invites, checkin_links, instagram_connections, login_attempts.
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

/* ---------- Accounts ---------- */

export async function listAccounts(): Promise<Account[]> {
  const rows = await db()<{ id: string; name: string; email: string; created_at: Date }[]>`
    select id, name, email, created_at from coaches where role = 'coach' order by created_at`;
  return rows.map((r) => ({ id: r.id, name: r.name, email: r.email, createdAt: r.created_at.toISOString() }));
}

/** The coach id for an email and password, or null. */
export async function checkLogin(email: string, password: string): Promise<string | null> {
  const [row] = await db()<{ id: string; password_hash: string | null }[]>`
    select id, password_hash from coaches where email = ${normEmail(email)} and role = 'coach'`;
  // Hash even when the email is unknown, so response time doesn't reveal which emails exist.
  const ok = await passwordMatches(password, row?.password_hash ?? "scrypt$x$00");
  return row && ok ? row.id : null;
}

export async function accountName(coachId: string): Promise<string | undefined> {
  if (coachId === OWNER) return undefined;
  const [row] = await db()<{ name: string }[]>`select name from coaches where id = ${coachId}`;
  return row?.name;
}

/* ---------- Invites ---------- */

export async function createInvite(createdBy: string = OWNER): Promise<Invite> {
  const code = randomToken(12);
  const [row] = await db()<{ created_at: Date }[]>`
    insert into coach_invites (code, created_by) values (${code}, ${createdBy}) returning created_at`;
  return { code, createdAt: row.created_at.toISOString() };
}

export async function listInvites(): Promise<Invite[]> {
  const rows = await db()<{ code: string; created_at: Date; used_by: string | null; used_at: Date | null }[]>`
    select code, created_at, used_by, used_at from coach_invites order by created_at desc limit 200`;
  return rows.map((r) => ({ code: r.code, createdAt: r.created_at.toISOString(), usedBy: r.used_by ?? undefined, usedAt: iso(r.used_at) }));
}

export async function inviteOpen(code: string): Promise<boolean> {
  const [row] = await db()`select 1 from coach_invites where code = ${code} and used_by is null`;
  return !!row;
}

/** Create a coach from an unused invite. Returns the new coach id or a reason it failed. */
export async function redeemInvite(code: string, name: string, email: string, password: string): Promise<{ id?: string; error?: string }> {
  const e = normEmail(email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) || e.length > 200) return { error: "Enter a valid email address." };
  if (password.length < 8) return { error: "Use a password with at least 8 characters." };
  if (password.length > 200) return { error: "That password is too long." };
  const passwordHash = await hashPassword(password);
  const id = `c_${randomToken(9).replace(/[^A-Za-z0-9]/g, "")}`;

  return db().begin(async (tx) => {
    // Lock the invite so the same link can't create two accounts.
    const [invite] = await tx`select used_by from coach_invites where code = ${code} for update`;
    if (!invite || invite.used_by) return { error: "This invite link has already been used or doesn't exist. Ask for a new one." };
    const [taken] = await tx`select 1 from coaches where email = ${e}`;
    if (taken) return { error: "An account with this email already exists. Log in instead." };
    await tx`
      insert into coaches (id, role, name, email, password_hash)
      values (${id}, 'coach', ${name.trim().slice(0, 80) || e.split("@")[0]}, ${e}, ${passwordHash})`;
    await tx`update coach_invites set used_by = ${id}, used_at = now() where code = ${code}`;
    return { id };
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

/** Which coach connected this Instagram account. Unknown accounts belong to the owner. */
export async function coachForInstagram(instagramUserId: string | undefined): Promise<string> {
  if (!instagramUserId) return OWNER;
  const [row] = await db()<{ coach_id: string }[]>`
    select coach_id from instagram_connections where instagram_user_id = ${instagramUserId}`;
  return row?.coach_id ?? OWNER;
}

/* ---------- Check-in links ---------- */

export async function checkinTarget(token: string): Promise<{ coach: string; client: string } | undefined> {
  if (!/^[\w-]{6,64}$/.test(token)) return undefined;
  const [row] = await db()<{ coach_id: string; client_id: string }[]>`
    select coach_id, client_id from checkin_links where token = ${token}`;
  return row ? { coach: row.coach_id, client: row.client_id } : undefined;
}

export async function newCheckinToken(coachId: string, clientId: string): Promise<string> {
  const token = randomToken(12);
  await db()`insert into checkin_links (token, coach_id, client_id) values (${token}, ${coachId}, ${clientId})`;
  return token;
}
