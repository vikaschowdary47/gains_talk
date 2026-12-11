import "server-only";
import type { DB } from "./types";
import { graphBase, graphVersion } from "./meta";
import { OWNER } from "./team-context";

/** Only the owner's workspace may use the app-wide Instagram/WhatsApp settings from Vercel. */
export function isOwnerData(db?: DB): boolean {
  return !db?.teamId || db.teamId === OWNER;
}

/**
 * Instagram API with Instagram Login ("Business Login for Instagram"): the coach taps
 * Connect Instagram, signs in on instagram.com, taps Allow, and we get an Instagram
 * user token for their professional (Creator or Business) account. No Facebook Page
 * and no business portfolio needed. Calls go to graph.instagram.com.
 *
 * Needs INSTAGRAM_APP_ID and INSTAGRAM_APP_SECRET (App Dashboard > Instagram >
 * API setup with Instagram login > Business login settings), and the redirect URL
 * below added there as an OAuth redirect URI.
 */
const IG_SETTINGS = ["INSTAGRAM_APP_ID", "INSTAGRAM_APP_SECRET"] as const;
const IG_SCOPES = ["instagram_business_basic", "instagram_business_manage_messages"];

/** Settings the server can't see (names only, never values). */
export function instagramMissing(): string[] {
  return IG_SETTINGS.filter((k) => !process.env[k]?.trim());
}

export function instagramLoginReady(): boolean {
  return instagramMissing().length === 0;
}

export function igRedirectUri(): string {
  return `${(process.env.APP_URL || "https://www.gainstalk.com").replace(/\/$/, "")}/api/instagram/callback`;
}

const G = () => `${graphBase()}/${graphVersion()}`;
/** graph.instagram.com, where Instagram Login tokens work. */
export const IG_BASE = () => `${process.env.INSTAGRAM_GRAPH_BASE || "https://graph.instagram.com"}/${graphVersion()}`;
export const FB_BASE = () => G();
const IG_ROOT = () => process.env.INSTAGRAM_GRAPH_BASE || "https://graph.instagram.com";

export function igAuthorizeUrl(state: string): string {
  const q = new URLSearchParams({
    client_id: process.env.INSTAGRAM_APP_ID!.trim(),
    redirect_uri: igRedirectUri(),
    response_type: "code",
    scope: IG_SCOPES.join(","),
    state,
  });
  return `${process.env.INSTAGRAM_OAUTH_BASE || "https://www.instagram.com"}/oauth/authorize?${q}`;
}

type MetaJson = { error?: { message?: string; code?: number } | string; error_message?: string; error_description?: string };
async function call<T>(url: string, init?: RequestInit): Promise<{ ok: boolean; status: number; data: T & MetaJson }> {
  const res = await fetch(url, { cache: "no-store", ...init });
  const data = (await res.json().catch(() => ({}))) as T & MetaJson;
  return { ok: res.ok && !data.error && !data.error_message, status: res.status, data };
}
const why = (d: MetaJson, status: number) =>
  (typeof d.error === "object" ? d.error?.message : d.error) || d.error_message || d.error_description || `HTTP ${status}`;

export interface IgConnection { userId: string; username?: string; token: string; expiresAt: string; connectedAt: string }

/** Long-lived Instagram tokens last 60 days; this is how far ahead we renew them. */
export const IG_RENEW_WITHIN_DAYS = 10;
const expiresIn = (seconds?: number) => new Date(Date.now() + (seconds || 60 * 86400) * 1000).toISOString();

/** Code from the redirect → long-lived token, the coach's account, webhook subscription. */
export async function igConnect(code: string): Promise<IgConnection> {
  const appId = process.env.INSTAGRAM_APP_ID!.trim();
  const secret = process.env.INSTAGRAM_APP_SECRET!.trim();

  // 1. Code → short-lived token (1 hour).
  const t = await call<{ access_token?: string; user_id?: string | number; data?: { access_token?: string; user_id?: string | number }[] }>(
    `${process.env.INSTAGRAM_API_BASE || "https://api.instagram.com"}/oauth/access_token`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: appId, client_secret: secret, grant_type: "authorization_code", redirect_uri: igRedirectUri(), code }),
    },
  );
  const short = t.data.access_token ?? t.data.data?.[0]?.access_token;
  if (!t.ok || !short) throw new Error(`Instagram didn't accept the sign-in: ${why(t.data, t.status)}`);

  // 2. Short-lived → long-lived token (60 days, renewed by the daily job).
  const l = await call<{ access_token?: string; expires_in?: number }>(
    `${IG_ROOT()}/access_token?${new URLSearchParams({ grant_type: "ig_exchange_token", client_secret: secret, access_token: short })}`,
  );
  if (!l.ok || !l.data.access_token) throw new Error(`Couldn't keep the Instagram connection: ${why(l.data, l.status)}`);
  const token = l.data.access_token;

  // 3. Which account is this? user_id is the professional account ID that DMs arrive under.
  const me = await call<{ user_id?: string | number; id?: string; username?: string; account_type?: string }>(
    `${IG_BASE()}/me?fields=user_id,username,account_type&access_token=${encodeURIComponent(token)}`,
  );
  if (!me.ok) throw new Error(`Couldn't read the Instagram account: ${why(me.data, me.status)}`);
  const userId = String(me.data.user_id ?? me.data.id ?? "");
  if (!userId) throw new Error("Instagram didn't say which account this is. Try Connect Instagram again.");

  // 4. Ask Instagram to send this account's DMs to our webhook.
  const s = await call<{ success?: boolean }>(
    `${IG_BASE()}/me/subscribed_apps?${new URLSearchParams({ subscribed_fields: "messages", access_token: token })}`,
    { method: "POST" },
  );
  if (!s.ok) throw new Error(`Connected, but Instagram wouldn't turn on message updates: ${why(s.data, s.status)}`);

  return { userId, username: me.data.username, token, expiresAt: expiresIn(l.data.expires_in), connectedAt: new Date().toISOString() };
}

/** Renew a long-lived Instagram token for another 60 days. */
export async function igRenewToken(token: string): Promise<{ token: string; expiresAt: string }> {
  const r = await call<{ access_token?: string; expires_in?: number }>(
    `${IG_ROOT()}/refresh_access_token?${new URLSearchParams({ grant_type: "ig_refresh_token", access_token: token })}`,
  );
  if (!r.ok || !r.data.access_token) throw new Error(why(r.data, r.status));
  return { token: r.data.access_token, expiresAt: expiresIn(r.data.expires_in) };
}

/** The token to use for Instagram calls: the connected account first, then INSTAGRAM_TOKEN. */
export function igToken(db?: DB): string | undefined {
  if (db?.settings.instagram?.token) return db.settings.instagram.token;
  return isOwnerData(db) ? process.env.INSTAGRAM_TOKEN?.trim() || undefined : undefined;
}

/** Where Instagram API calls go for the connected account (or a hand-pasted token on the owner account). */

export function igApi(db?: DB): { base: string; account: string } {
  const c = db?.settings.instagram;
  // Instagram Login tokens start with "IG" and work on graph.instagram.com as "me".
  // (Older connections made with a business login used graph.facebook.com and the account ID.)
  if (c) return c.token.startsWith("IG") ? { base: IG_BASE(), account: "me" } : { base: G(), account: c.userId };
  if (!isOwnerData(db)) return { base: G(), account: "me" };
  if (db?.settings.igRoute) return db.settings.igRoute;
  // A token generated in the App Dashboard: Instagram user tokens start with "IG" and use
  // graph.instagram.com; business (system-user) tokens use graph.facebook.com and need the account ID.
  const token = process.env.INSTAGRAM_TOKEN?.trim() || "";
  const account = process.env.INSTAGRAM_ACCOUNT_ID?.trim() || "me";
  if (token.startsWith("IG")) return { base: IG_BASE(), account: "me" };
  return { base: G(), account };
}
