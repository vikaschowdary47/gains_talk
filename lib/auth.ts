/**
 * Owner login. One password (APP_PASSWORD in Vercel) unlocks the app.
 * The cookie holds an expiry and a signature, so it can't be forged, and
 * changing APP_PASSWORD signs every device out. Uses Web Crypto so it
 * runs in the proxy as well as in routes.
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

export async function makeSession(): Promise<string | null> {
  const key = secret();
  if (!key) return null;
  const exp = String(Date.now() + SESSION_DAYS * 864e5);
  return `${exp}.${await sign(exp, key)}`;
}

export async function validSession(token: string | undefined): Promise<boolean> {
  const key = secret();
  if (!key || !token) return false;
  const [exp, sig] = token.split(".");
  if (!exp || !sig || !(Number(exp) > Date.now())) return false;
  return sameText(sig, await sign(exp, key));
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
