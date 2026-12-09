import "server-only";
import crypto from "node:crypto";

/**
 * Sign in with Google (OpenID Connect, authorization code + PKCE).
 * Needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET from Google Cloud ->
 * Google Auth Platform -> Clients. Only name and email are asked for.
 */

export const GOOGLE_COOKIE = "gt_google";

export function googleReady(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

/** Where Google sends people back to: this site, whichever address they used. */
export function callbackUrl(req: Request): string {
  return new URL("/api/auth/google/callback", req.url).toString();
}

/** Only paths on this site, so a link can't bounce people somewhere else. */
export function safeNext(next: string | null | undefined): string {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/";
}

export interface PendingSignIn {
  state: string;
  verifier: string;
  invite?: string;
  next: string;
  /** Anonymous landing page visit, for counting sign-ups per source. */
  visit?: string;
}

const b64url = (b: Buffer) => b.toString("base64url");

export function startSignIn(req: Request, invite: string | undefined, next: string, visit?: string): { url: string; pending: PendingSignIn } {
  const state = b64url(crypto.randomBytes(24));
  const verifier = b64url(crypto.randomBytes(48));
  const challenge = b64url(crypto.createHash("sha256").update(verifier).digest());
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: callbackUrl(req),
    response_type: "code",
    scope: "openid email profile",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return { url: url.toString(), pending: { state, verifier, invite, next, visit } };
}

export function encodePending(p: PendingSignIn): string {
  return Buffer.from(JSON.stringify(p)).toString("base64url");
}

export function decodePending(raw: string | undefined): PendingSignIn | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    return typeof p.state === "string" && typeof p.verifier === "string" ? { ...p, next: safeNext(p.next) } : null;
  } catch {
    return null;
  }
}

/** Swap Google's one-time code for the person's verified name and email. */
export async function finishSignIn(req: Request, code: string, verifier: string): Promise<{ sub: string; email: string; name: string } | { error: string }> {
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: callbackUrl(req),
      grant_type: "authorization_code",
      code_verifier: verifier,
    }),
    cache: "no-store",
  });
  const token = (await tokenRes.json().catch(() => ({}))) as { access_token?: string; error_description?: string };
  if (!tokenRes.ok || !token.access_token) return { error: token.error_description || "Google didn't confirm the sign-in." };

  // Asked straight from Google over HTTPS with the fresh token, so it can be trusted as is.
  const meRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${token.access_token}` },
    cache: "no-store",
  });
  const me = (await meRes.json().catch(() => ({}))) as { sub?: string; email?: string; email_verified?: boolean; name?: string };
  if (!meRes.ok || !me.sub || !me.email) return { error: "Couldn't read your Google account." };
  if (!me.email_verified) return { error: "Your Google email isn't verified yet." };
  return { sub: me.sub, email: me.email, name: me.name ?? "" };
}
