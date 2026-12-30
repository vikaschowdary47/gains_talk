import "server-only";
import crypto from "node:crypto";
import type { DB, WhatsAppConnection } from "./types";
import { graphBase, graphVersion } from "./meta";
import { isOwnerData } from "./instagram";

/**
 * WhatsApp through Meta's Embedded Signup (GainsTalk is the Tech Provider).
 *
 * The coach taps Connect WhatsApp, a Meta window opens and they:
 *  - sign in with Facebook and pick or create their business portfolio,
 *  - type the number they want to use. A number already on the WhatsApp
 *    Business app: they scan a QR code in that app and keep using it on their
 *    phone (coexistence). A new number: Meta texts or calls it with a code.
 * Nobody can connect a number they can't receive a code or QR scan on.
 *
 * Meta hands the page a one-time code, which the server swaps for the
 * business's token, then: link the account's webhooks to us, register the
 * number (new numbers only) and, for Business app numbers, ask for contacts.
 *
 * Needs META_APP_ID, META_APP_SECRET and WHATSAPP_CONFIG_ID (the Embedded
 * Signup configuration from Facebook Login for Business).
 */
const WA_SETTINGS = ["META_APP_ID", "META_APP_SECRET", "WHATSAPP_CONFIG_ID"] as const;

export function whatsappMissing(): string[] {
  return WA_SETTINGS.filter((k) => !process.env[k]?.trim());
}

export function whatsappSignupReady(): boolean {
  return whatsappMissing().length === 0;
}

const G = () => `${graphBase()}/${graphVersion()}`;

type MetaJson = { error?: { message?: string; code?: number; error_subcode?: number; error_user_msg?: string } };
async function call<T>(path: string, token: string, init?: RequestInit): Promise<{ ok: boolean; status: number; data: T & MetaJson }> {
  try {
    const res = await fetch(`${G()}${path}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
      ...init,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init?.body ? { "Content-Type": "application/json" } : {}), ...(init?.headers ?? {}) },
    });
    const data = (await res.json().catch(() => ({}))) as T & MetaJson;
    return { ok: res.ok && !data.error, status: res.status, data };
  } catch (e) {
    return { ok: false, status: 0, data: { error: { message: String(e) } } as T & MetaJson };
  }
}
const why = (d: MetaJson, status: number) => (d.error?.error_user_msg || d.error?.message || `HTTP ${status}`).replace(/\.+$/, "");

interface PhoneInfo {
  id: string;
  display_phone_number?: string;
  verified_name?: string;
  code_verification_status?: string;
  platform_type?: string;
  is_on_biz_app?: boolean;
}

export interface ConnectInput {
  code: string;
  wabaId?: string;
  phoneId?: string;
  /** Meta said the coach connected a WhatsApp Business app number (FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING). */
  businessApp?: boolean;
}

export interface ConnectResult {
  conn: WhatsAppConnection;
  /** Things that didn't work but don't stop messages arriving. */
  warnings: string[];
}

/** The Embedded Signup code → a connected, registered number with webhooks on. */
export async function waConnect(input: ConnectInput): Promise<ConnectResult> {
  const warnings: string[] = [];
  const appId = process.env.META_APP_ID!;
  const q = new URLSearchParams({ client_id: appId, client_secret: process.env.META_APP_SECRET!, code: input.code });
  const t = await call<{ access_token?: string }>(`/oauth/access_token?${q}`, "");
  if (!t.ok || !t.data.access_token) throw new Error(`Meta didn't accept the sign-in: ${why(t.data, t.status)}. Try Connect WhatsApp again.`);
  const token = t.data.access_token;

  // Meta's window normally tells the page which account and number were picked.
  // If it didn't, the token itself lists the WhatsApp accounts it was given.
  let wabaId = input.wabaId && /^\d+$/.test(input.wabaId) ? input.wabaId : undefined;
  if (!wabaId) {
    const dbg = await call<{ data?: { granular_scopes?: { scope: string; target_ids?: string[] }[] } }>(
      `/debug_token?input_token=${encodeURIComponent(token)}`,
      `${appId}|${process.env.META_APP_SECRET}`,
    );
    wabaId = dbg.data.data?.granular_scopes?.find((s) => s.scope === "whatsapp_business_management")?.target_ids?.[0];
  }
  if (!wabaId) throw new Error("Meta didn't share a WhatsApp Business account. Connect again and finish every step in Meta's window.");

  const fields = "id,display_phone_number,verified_name,code_verification_status,platform_type,is_on_biz_app";
  let nums = await call<{ data?: PhoneInfo[] }>(`/${wabaId}/phone_numbers?fields=${fields}`, token);
  if (!nums.ok) nums = await call<{ data?: PhoneInfo[] }>(`/${wabaId}/phone_numbers?fields=id,display_phone_number,verified_name,code_verification_status`, token);
  if (!nums.ok) throw new Error(`Couldn't read the WhatsApp number: ${why(nums.data, nums.status)}`);
  const list = nums.data.data ?? [];
  // Meta doesn't always say which number was just added (WhatsApp Business app numbers often come without it):
  // then prefer the Business app number, else the only or first number on the account.
  const phone =
    list.find((n) => n.id === input.phoneId) ??
    (input.phoneId ? { id: input.phoneId } : (input.businessApp ? list.find((n) => n.is_on_biz_app) : undefined) ?? list[0]);
  if (!phone) throw new Error("No phone number was added in Meta's window. Connect again and add the number you message clients from.");

  // Send this account's messages to GainsTalk's webhook.
  const sub = await call<{ success?: boolean }>(`/${wabaId}/subscribed_apps`, token, { method: "POST" });
  if (!sub.ok) throw new Error(`Connected, but WhatsApp wouldn't send messages here: ${why(sub.data, sub.status)}`);

  const businessApp = Boolean(input.businessApp || phone.is_on_biz_app);
  const conn: WhatsAppConnection = {
    phoneId: phone.id,
    wabaId,
    token,
    number: phone.display_phone_number,
    name: phone.verified_name,
    businessApp,
    connectedAt: new Date().toISOString(),
  };

  if (!businessApp) {
    // A new number has to be switched on for the Cloud API. The PIN is WhatsApp's
    // two-step verification code for the number; GainsTalk keeps it encrypted.
    const pin = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
    const reg = await call<{ success?: boolean }>(`/${phone.id}/register`, token, {
      method: "POST",
      body: JSON.stringify({ messaging_product: "whatsapp", pin }),
    });
    if (reg.ok) conn.pin = pin;
    else warnings.push(`WhatsApp didn't finish switching the number on (${why(reg.data, reg.status)}). Tap Check connection in a few minutes.`);
  } else {
    // Business app numbers: names and numbers from the app's contacts, so the coach can pick clients.
    const sync = await requestSync(conn, "smb_app_state_sync");
    if (sync.ok) conn.contactsSyncAt = new Date().toISOString();
    else warnings.push(`Couldn't bring in your WhatsApp contacts: ${sync.error}`);
  }
  return { conn, warnings };
}

/** Contacts or past chats from the WhatsApp Business app. Meta allows each once, within 24 hours of connecting. */
export async function requestSync(conn: WhatsAppConnection, type: "smb_app_state_sync" | "history"): Promise<{ ok: boolean; error?: string }> {
  const r = await call<{ request_id?: string }>(`/${conn.phoneId}/smb_app_data`, conn.token, {
    method: "POST",
    body: JSON.stringify({ messaging_product: "whatsapp", sync_type: type }),
  });
  return r.ok ? { ok: true } : { ok: false, error: why(r.data, r.status) };
}

/** Past chats can still be asked for: Business app number, not asked yet, connected less than 24 hours ago. */
export function historyAvailable(conn: WhatsAppConnection | undefined, now = Date.now()): boolean {
  if (!conn?.businessApp || conn.historySyncAt) return false;
  return now - Date.parse(conn.connectedAt) < 23.5 * 3600_000;
}

/** Token and number id for sending: the coach's connected number, else the owner's settings from Vercel. */
export function waRoute(db?: DB): { token: string; phoneId: string } | undefined {
  const c = db?.settings.whatsapp;
  if (c?.token && c.phoneId) return { token: c.token, phoneId: c.phoneId };
  if (isOwnerData(db) && process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID) {
    return { token: process.env.WHATSAPP_TOKEN, phoneId: process.env.WHATSAPP_PHONE_NUMBER_ID };
  }
  return undefined;
}

/** Tell Meta to stop sending this account's messages here (used on Disconnect). Best effort. */
export async function waUnsubscribe(conn: WhatsAppConnection): Promise<void> {
  await call(`/${conn.wabaId}/subscribed_apps`, conn.token, { method: "DELETE" });
}
