/**
 * Logins. The owner signs in with APP_PASSWORD; other coaches with their email
 * and password. The cookie holds the coach, an expiry and a signature, so it
 * can't be forged. Changing APP_PASSWORD (or AUTH_SECRET) signs everyone out.
 * Uses Web Crypto so it runs in the proxy as well as in routes.
 */
export const SESSION_COOKIE = "gt_session";
export const SESSION_DAYS = 30;

function secret(): string | null {
  const pw = process.env.APP_PASSWORD?.trim();
  if (!pw) return null;
  return `${pw}|${process.env.AUTH_SECRET ?? ""}|gainstalk-owner-v1`;
}

export function loginConfigured(): boolean {
  return secret() !== null;
}

async function sign(text: string, key: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(text));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** A signed login cookie for one coach: "<coach>.<expiry>.<signature>". */
export async function makeSession(coachId: string): Promise<string | null> {
  const key = secret();
  if (!key || !/^[\w-]+$/.test(coachId)) return null;
  const exp = String(Date.now() + SESSION_DAYS * 864e5);
  return `${coachId}.${exp}.${await sign(`${coachId}.${exp}`, key)}`;
}

/** The coach a login cookie belongs to, or null if it's missing, expired or forged. */
export async function readSession(token: string | undefined): Promise<string | null> {
  const key = secret();
  if (!key || !token) return null;
  const [coach, exp, sig] = token.split(".");
  if (!coach || !exp || !sig || !(Number(exp) > Date.now())) return null;
  return sameText(sig, await sign(`${coach}.${exp}`, key)) ? coach : null;
}

/** When a (valid) login cookie was issued, in ms. */
export function sessionIssuedAt(token: string): number {
  const exp = Number(token.split(".")[1]);
  return exp - SESSION_DAYS * 864e5;
}

export async function validSession(token: string | undefined): Promise<boolean> {
  return (await readSession(token)) !== null;
}

export async function passwordMatches(given: string): Promise<boolean> {
  const pw = process.env.APP_PASSWORD?.trim();
  if (!pw || !given) return false;
  // Compare signatures so the check takes the same time whatever was typed.
  const key = "gainstalk-password-check";
  return sameText(await sign(given.trim(), key), await sign(pw, key));
}

/** Only allow redirects back into this app. */
export function safeNext(next: string | null | undefined): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
}
