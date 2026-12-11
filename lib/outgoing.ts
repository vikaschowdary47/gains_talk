import "server-only";
import type { Channel, CoachPromise, DB, Message } from "./types";
import type { SendResult } from "./send";
import { manualSendUrl } from "./channels";
import { detectPromise } from "./promises";
import { uid } from "./util";

/** Apps that only let a business message someone within 24 hours of that person's last message. */
const WINDOWED: Channel[] = ["instagram", "messenger", "whatsapp"];
const WINDOW_MS = 24 * 60 * 60 * 1000;

/** When the 24-hour reply window on this channel closes, or null if it's closed (or the channel has none). */
export function windowClosesAt(db: DB, clientId: string, channel: Channel): string | null | "none" {
  if (!WINDOWED.includes(channel)) return "none";
  const last = db.messages
    .filter((m) => m.clientId === clientId && m.direction === "in" && m.channel === channel)
    .reduce<string | null>((latest, m) => (!latest || m.at > latest ? m.at : latest), null);
  if (!last) return null;
  const closes = Date.parse(last) + WINDOW_MS;
  return closes > Date.now() ? new Date(closes).toISOString() : null;
}

/** The "open the chat yourself" result, used when the app won't let GainsTalk send. */
export function manualResult(db: DB, clientId: string, channel: Channel, text: string, error: string): SendResult {
  const contact = db.contacts.find((c) => c.id === clientId);
  const handles = contact?.handles.filter((h) => h.channel === channel).map((h) => h.value) ?? [];
  const link = handles.find((h) => !/^\d{6,}$/.test(h)) ?? (channel === "whatsapp" || channel === "texts" ? handles[0] : undefined);
  return { via: "manual", openUrl: manualSendUrl(channel, link, text), error };
}

/**
 * Save a message the coach sent. Instagram echoes every sent DM back to the webhook,
 * sometimes before this save lands; if the echo got here first, fill in that one message
 * instead of adding a twin. Also marks the client's waiting messages as answered.
 */
export function recordSent(
  fresh: DB,
  o: { clientId: string; channel: Channel; text: string; result: SendResult | { via: "demo" }; sentBy?: string },
): CoachPromise | null {
  const at = new Date().toISOString();
  const out = {
    id: uid("m_"),
    clientId: o.clientId,
    channel: o.channel,
    direction: "out" as const,
    text: o.text,
    at,
    status: "info" as const,
    ...(o.sentBy ? { sentBy: o.sentBy } : {}),
  };
  const r = o.result as SendResult & { via: string };
  const externalId = r.externalId || undefined;
  const saved = { ...out, sentVia: r.via, ...(r.error ? { sendError: r.error } : {}), ...(externalId ? { externalId } : {}) } as Message;
  const echo = r.via === "api"
    ? fresh.messages.find(
        (x) => x.clientId === o.clientId && x.direction === "out" && !x.sentVia &&
          ((externalId && x.externalId === externalId) ||
            (x.text.trim() === o.text.trim() && Math.abs(Date.parse(x.at) - Date.parse(at)) < 10 * 60_000)),
      )
    : undefined;
  if (echo) Object.assign(echo, { ...saved, id: echo.id, at: echo.at });
  else fresh.messages.push(saved);
  // Anything the client was waiting on is now answered (unless it only got copied for sending by hand).
  if (r.via !== "manual") {
    for (const m of fresh.messages) {
      if (m.clientId === o.clientId && m.status === "needs_reply") {
        m.status = "replied";
        m.repliedWith = o.text;
      }
    }
  }
  return detectPromise(fresh, out);
}

/** The app this client last messaged from (Instagram, WhatsApp...), else their first saved handle. */
export function replyChannel(db: DB, clientId: string): Channel {
  const last = [...db.messages]
    .filter((m) => m.clientId === clientId && m.direction === "in" && m.channel !== "checkin")
    .sort((a, b) => b.at.localeCompare(a.at))[0];
  const contact = db.contacts.find((c) => c.id === clientId);
  return last?.channel ?? contact?.handles[0]?.channel ?? "portal";
}
