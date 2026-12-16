import "server-only";
import type { Channel, Contact, DB } from "./types";
import { manualSendUrl } from "./channels";
import { graphBase, graphVersion } from "./meta";
import { igApi, igToken, isOwnerData } from "./instagram";
import { waRoute } from "./whatsapp";

export interface SendResult {
  via: "api" | "manual";
  /** Opens the client's chat so the coach can paste and send. */
  openUrl?: string;
  error?: string;
  /** The platform's id for the sent message, to match later delivery updates. */
  externalId?: string;
}

export function whatsappApiReady(db?: DB): boolean {
  return Boolean(waRoute(db));
}
export function instagramApiReady(db?: DB): boolean {
  return Boolean(igToken(db));
}
export function messengerApiReady(db?: DB): boolean {
  return isOwnerData(db) && Boolean(process.env.MESSENGER_PAGE_TOKEN);
}

const isNumericId = (v: string) => /^\d{6,}$/.test(v);

/** Turn Meta's error into a sentence a coach can act on. */
export function explainMetaError(app: string, raw: string | { code?: number; message?: string; error_data?: { details?: string } }): string {
  let code: number | undefined;
  let subcode: number | undefined;
  let message = "";
  if (typeof raw === "object") raw = JSON.stringify({ error: raw });
  try {
    const e = (JSON.parse(raw) as { error?: { code?: number; error_subcode?: number; message?: string; error_data?: { details?: string } } }).error;
    code = e?.code;
    subcode = e?.error_subcode;
    message = e?.error_data?.details || e?.message || "";
  } catch {
    message = raw.slice(0, 160);
  }
  if (code === 131031) return `Meta has locked your ${app} Business account, so it isn't delivering messages. Check WhatsApp Manager (Business Support Home) for the reason, or contact Meta support.`;
  if (code === 131030) return `${app} only lets a test number send to numbers on its list. Add this number under "To" on Meta's API Setup page, then send again.`;
  if (code === 190) return `Your ${app} access token has expired. Make a new one, put it in Vercel and redeploy.`;
  // Instagram/Messenger: the client hasn't messaged in the last 24 hours, so apps can't message them.
  if (subcode === 2534022 || subcode === 2018278 || /outside of allowed window/i.test(message)) {
    return `It's been more than 24 hours since this client last messaged, and ${app} only lets apps reply within 24 hours. Send it from the ${app} app instead: it's copied for you.`;
  }
  if (code === 131047) return `It's been more than 24 hours since this client last messaged, so ${app} won't deliver a free-form reply. Send it from the ${app} app instead: it's copied for you.`;
  if (code === 133010 || code === 133000) return `This ${app} number isn't switched on for sending yet. Open Channels and tap Check connection.`;
  if (code === 131042) return `Meta needs a payment method on your ${app} account before it can send this. Add one in WhatsApp Manager.`;
  if (code === 131026) return `${app} couldn't deliver to this number. Check that it's on ${app}.`;
  if (code === 10 || code === 200) return `The app doesn't have permission to send on ${app}.`;
  return `${app} didn't accept the message${message ? `: ${message}` : "."}`;
}

let lastId: string | undefined;
async function post(url: string, headers: Record<string, string>, body: unknown): Promise<string | null> {
  lastId = undefined;
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
    const text = await res.text();
    if (!res.ok) return text;
    try {
      const json = JSON.parse(text) as { messages?: { id?: string }[]; message_id?: string };
      lastId = json.messages?.[0]?.id ?? json.message_id;
    } catch {
      /* fine: some APIs return no body */
    }
    return null;
  } catch (e) {
    return String(e);
  }
}

/**
 * Send a reply the coach approved. WhatsApp, Instagram and Messenger go out
 * through Meta's APIs when they're configured. Everything else returns a link:
 * the app copies the reply and opens the chat, and the coach taps send.
 */
/** The client's own GainsTalk page (check-ins and messages), if they have one. */
export function clientPageUrl(contact: Contact): string | undefined {
  if (!contact.checkinToken) return undefined;
  const base = (process.env.APP_URL || "https://www.gainstalk.com").replace(/\/$/, "");
  return `${base}/checkin/${contact.checkinToken}`;
}

/**
 * GainsTalk's own channel: the reply is shown on the client's page, and emailed
 * to them when we have their email. Works whatever Meta allows.
 */
async function sendToClientPage(contact: Contact, text: string, db?: DB): Promise<SendResult> {
  const url = clientPageUrl(contact);
  if (contact.email && url) {
    const { sendEmail } = await import("./email");
    const coach = db?.settings.coachName || "Your coach";
    await sendEmail({
      to: contact.email,
      subject: `${coach} replied`,
      text: `${coach} replied:\n\n${text}`,
      button: { label: "Reply", url },
    }).catch(() => false);
  }
  return { via: "api" };
}

export async function sendReply(contact: Contact, channel: Channel, text: string, db?: DB): Promise<SendResult> {
  if (channel === "portal") return sendToClientPage(contact, text, db);

  const handles = contact.handles.filter((h) => h.channel === channel).map((h) => h.value);
  // Numeric platform ids are for the API; usernames make better "open chat" links.
  const apiId = handles.find(isNumericId);
  const linkHandle = (channel === "instagram" || channel === "messenger" ? handles.find((h) => !isNumericId(h)) : handles[0]) ?? handles[0];
  const manual = (error?: string): SendResult => ({ via: "manual", openUrl: manualSendUrl(channel, linkHandle, text), ...(error ? { error } : {}) });

  const wa = channel === "whatsapp" ? waRoute(db) : undefined;
  // WhatsApp sends to phone numbers. (Some clients may only have a WhatsApp user id; those copy and open instead.)
  const waTo = handles.find((h) => /^\+?[\d\s().-]{7,}$/.test(h));
  if (wa && waTo) {
    const err = await post(
      `${graphBase()}/${graphVersion()}/${wa.phoneId}/messages`,
      { Authorization: `Bearer ${wa.token}` },
      { messaging_product: "whatsapp", recipient_type: "individual", to: waTo.replace(/\D/g, ""), type: "text", text: { body: text, preview_url: false } }
    );
    if (!err) return { via: "api", ...(lastId ? { externalId: lastId } : {}) };
    console.error("[send] WhatsApp API error:", err);
    return manual(withCopyNote(explainMetaError("WhatsApp", err)));
  }

  if (channel === "instagram" && instagramApiReady(db) && apiId) {
    const err = await post(
      `${igApi(db).base}/${igApi(db).account}/messages`,
      { Authorization: `Bearer ${igToken(db)}` },
      { recipient: { id: apiId }, message: { text } }
    );
    // Keep Instagram's message id: its echo of this reply carries the same id.
    if (!err) return { via: "api", ...(lastId ? { externalId: lastId } : {}) };
    console.error("[send] Instagram API error:", err);
    return manual(withCopyNote(explainMetaError("Instagram", err)));
  }

  if (channel === "messenger" && messengerApiReady(db) && apiId) {
    const err = await post(
      `${graphBase()}/${graphVersion()}/me/messages?access_token=${encodeURIComponent(process.env.MESSENGER_PAGE_TOKEN!)}`,
      {},
      { recipient: { id: apiId }, messaging_type: "RESPONSE", message: { text } }
    );
    if (!err) return { via: "api" };
    console.error("[send] Messenger API error:", err);
    return manual(withCopyNote(explainMetaError("Messenger", err)));
  }

  return manual();
}

/** Errors already say the reply was copied; others get the note once. */
function withCopyNote(why: string): string {
  return /copied/i.test(why) ? why : `${why} The reply is copied so you can send it yourself.`;
}
