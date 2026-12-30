import { after } from "next/server";
import { logPendingStats } from "@/lib/stats";
import { updateDB } from "@/lib/store";
import { admit, findByHandle } from "@/lib/privacy";
import { addHandle, ingest } from "@/lib/ingest";
import { explainMetaError } from "@/lib/send";
import { verifyChallenge, verifyMetaSignature } from "@/lib/meta";
import { uid } from "@/lib/util";
import { SIGNATURE_HELP, describe, logHook, loggedChallenge, recordHook } from "@/lib/hooklog";
import { teamForWhatsApp } from "@/lib/accounts";
import { runAsTeam } from "@/lib/team-context";
import type { IngestResult } from "@/lib/ingest";
import { PHOTO_TEXT, savePhotos, type PhotoJob } from "@/lib/photos";
import type { DB } from "@/lib/types";

export const dynamic = "force-dynamic";
/** One batch of past chats can hold thousands of messages. */
export const maxDuration = 60;

/** Meta calls this once to confirm the webhook URL. */
export async function GET(req: Request) {
  return loggedChallenge("whatsapp", verifyChallenge(req, process.env.WHATSAPP_VERIFY_TOKEN || process.env.META_VERIFY_TOKEN));
}

type WaContent = { text?: { body: string }; image?: { id?: string; caption?: string }; video?: { caption?: string }; document?: { caption?: string; filename?: string }; reaction?: { emoji?: string } };
type WaMessage = WaContent & { from?: string; from_user_id?: string; to?: string; id: string; timestamp: string; type: string };

interface WaValue {
  metadata?: { phone_number_id?: string; display_phone_number?: string };
  contacts?: { wa_id?: string; user_id?: string; profile?: { name?: string } }[];
  messages?: WaMessage[];
  /** Coexistence: messages the coach sent from the WhatsApp Business app on their phone. */
  message_echoes?: (WaMessage & { to_user_id?: string })[];
  /** Delivery updates for messages we sent: sent, delivered, read or failed. */
  statuses?: { id: string; status: string; errors?: { code?: number; message?: string; error_data?: { details?: string } }[] }[];
  /** Coexistence: past chats from the WhatsApp Business app, in chunks. */
  history?: { metadata?: { phase?: number; progress?: number }; threads?: { id?: string; context?: { wa_id?: string; user_id?: string }; messages?: WaMessage[] }[]; errors?: { code?: number }[] }[];
  /** Coexistence: contacts from the WhatsApp Business app. */
  state_sync?: { type?: string; action?: "add" | "remove"; contact?: { full_name?: string; first_name?: string; phone_number?: string; user_id?: string } }[];
  /** account_update: e.g. the coach removed GainsTalk from their WhatsApp account. */
  event?: string;
}
type Entry = { id?: string; changes?: { field?: string; value?: WaValue }[] };

/** Photos, voice notes and files in past chats, and message types WhatsApp doesn't pass on to apps. */
const NOT_SHARED = "[Photo, voice note or other message. Open WhatsApp to see it.]";
const textOf = (m: WaContent & { type: string }) =>
  m.text?.body ?? m.image?.caption ?? m.video?.caption ?? m.document?.caption ?? (m.type === "image" ? PHOTO_TEXT : undefined) ?? (m.reaction?.emoji ? `Reacted ${m.reaction.emoji}` : undefined) ?? (["media_placeholder", "errors", "unsupported", "unknown"].includes(m.type) ? NOT_SHARED : `[${m.type} message]`);

/**
 * Everything WhatsApp sends for connected numbers: client messages, the coach's
 * own replies from the Business app, delivery failures, contacts and past chats.
 * Each number belongs to one team. Every message passes the privacy gate:
 * only chosen clients are stored.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifyMetaSignature(raw, req.headers.get("x-hub-signature-256"))) {
    await recordHook("whatsapp", false, SIGNATURE_HELP);
    return new Response("Bad signature", { status: 401 });
  }
  let payload: { entry?: Entry[] };
  try {
    payload = JSON.parse(raw || "{}");
  } catch {
    return Response.json({ ok: true, stored: 0 });
  }

  // Group the changes by the team that owns the number (or the WhatsApp account).
  const byTeam = new Map<string, Entry[]>();
  for (const entry of payload.entry ?? []) {
    const phoneId = entry.changes?.find((c) => c.value?.metadata?.phone_number_id)?.value?.metadata?.phone_number_id;
    const team = await teamForWhatsApp(phoneId, entry.id);
    byTeam.set(team, [...(byTeam.get(team) ?? []), entry]);
  }
  let stored = 0;
  for (const [team, entries] of byTeam) {
    const done = await runAsTeam(team, () => handle(entries));
    stored += done.stored;
    if (done.photos.length) after(() => savePhotos(team, done.photos));
  }
  if (stored) after(() => logPendingStats());
  return Response.json({ ok: true, stored });
}

/** Past chats arrive in several batches at once, so each one is applied to fresh data and retried if another saved first. */
const handle = (entries: Entry[]): Promise<Applied> => updateDB((db) => apply(db, entries));

interface Applied {
  stored: number;
  photos: PhotoJob[];
}

function apply(db: DB, entries: Entry[]): Applied {
  const photos: PhotoJob[] = [];
  /** Photos are fetched only for messages that were saved, so only for chosen clients. */
  const wantPhoto = (m: WaMessage) => {
    if (m.image?.id && db.messages.some((x) => x.externalId === m.id && !x.photos?.length)) photos.push({ externalId: m.id, mediaId: m.image.id });
  };
  let stored = 0;
  let echoes = 0;
  const results: IngestResult[] = [];
  const notes: string[] = [];
  tidyImported(db);

  for (const entry of entries) {
    for (const change of entry.changes ?? []) {
      const v = change.value ?? {};
      const names = new Map((v.contacts ?? []).map((c) => [c.wa_id ?? c.user_id ?? "", c.profile?.name]));

      for (const msg of v.messages ?? []) {
        const handle = msg.from ?? msg.from_user_id;
        if (!handle) continue;
        // After a past-chats import, WhatsApp re-sends recent photos and files as if they were new. They aren't:
        // for clients the photo goes on the old message, and nobody else should show up on Today for them.
        const connectedAt = Date.parse(db.settings.whatsapp?.connectedAt ?? "");
        if (db.settings.whatsapp?.historySyncAt && Number(msg.timestamp) * 1000 < connectedAt) {
          saveHistory(db, handle, msg);
          wantPhoto(msg);
          continue;
        }
        const res = ingest(db, { channel: "whatsapp", handle, name: names.get(handle), text: textOf(msg), at: Number(msg.timestamp) * 1000, externalId: msg.id });
        results.push(res);
        if (res.stored) {
          stored++; // non-clients are dropped inside ingest, never stored
          if (msg.from && msg.from_user_id) addHandle(res.client, "whatsapp", msg.from_user_id);
          wantPhoto(msg);
        }
      }

      for (const st of v.statuses ?? []) {
        if (st.status !== "failed") continue;
        const sent = db.messages.find((m) => m.direction === "out" && m.externalId === st.id);
        const why = explainMetaError("WhatsApp", st.errors?.[0] ?? {});
        if (sent) sent.sendError = `Not delivered. ${why}`;
        notes.push(`A reply wasn't delivered. ${why}`);
      }

      for (const echo of v.message_echoes ?? []) {
        if (saveOwnMessage(db, echo.to ?? echo.to_user_id, echo, true)) {
          stored++;
          echoes++;
          wantPhoto(echo);
        }
      }

      for (const chunk of v.history ?? []) {
        if (chunk.errors?.some((e) => e.code === 2593109)) {
          notes.push("Past chats weren't shared: the WhatsApp Business app said no.");
          continue;
        }
        let n = 0;
        let sent = 0;
        let clientChats = 0;
        for (const thread of chunk.threads ?? []) {
          const who = thread.context?.wa_id ?? thread.id ?? thread.context?.user_id;
          if (who && findByHandle(db, "whatsapp", who)?.isClient) clientChats++;
          for (const m of thread.messages ?? []) {
            sent++;
            if (saveHistory(db, who, m)) n++;
          }
        }
        stored += n;
        if (db.settings.whatsapp) db.settings.whatsapp.historyImported = (db.settings.whatsapp.historyImported ?? 0) + n;
        const progress = chunk.metadata?.progress;
        const chats = chunk.threads?.length ?? 0;
        notes.push(
          `Past chats: WhatsApp sent ${sent} message${sent === 1 ? "" : "s"} from ${chats} chat${chats === 1 ? "" : "s"}, ${clientChats} with your clients. ${n} brought in${progress !== undefined ? ` (${progress}% done)` : ""}.`,
        );
      }

      let contacts = 0;
      for (const s of v.state_sync ?? []) {
        if (s.type !== "contact" || !s.contact) continue;
        const handle = s.contact.phone_number ?? s.contact.user_id;
        if (!handle) continue;
        if (s.action === "remove") {
          db.pending = db.pending.filter((p) => !(p.handle.channel === "whatsapp" && p.handle.value === handle));
          continue;
        }
        if (findByHandle(db, "whatsapp", handle)) continue;
        // Name and number only, never messages: the coach picks clients from these.
        admit(db, "whatsapp", handle, s.contact.full_name || s.contact.first_name, true);
        db.settings.ignoredCount = Math.max(0, db.settings.ignoredCount - 1); // a contact list isn't an ignored message
        contacts++;
      }
      if (contacts) {
        if (db.settings.whatsapp) db.settings.whatsapp.contactsShared = (db.settings.whatsapp.contactsShared ?? 0) + contacts;
        notes.push(`${contacts} WhatsApp contact${contacts === 1 ? "" : "s"} shared. Pick your clients under Clients → From WhatsApp.`);
      }

      if (change.field === "account_update" && v.event) {
        if (/PARTNER_REMOVED|ACCOUNT_DELETED|DISCONNECTED/i.test(v.event) && db.settings.whatsapp && entry.id === db.settings.whatsapp.wabaId) {
          delete db.settings.whatsapp;
          notes.push("WhatsApp was disconnected from GainsTalk in Meta. Connect again to keep getting messages.");
        } else notes.push(`WhatsApp account update: ${v.event.toLowerCase().replace(/_/g, " ")}.`);
      }
    }
  }

  const summary = [...(results.length || echoes ? [describe(results, echoes)] : []), ...notes].join(" ");
  if (summary) logHook(db, "whatsapp", !notes.some((n) => /wasn't|weren't|disconnected/.test(n)), summary);
  return { stored, photos };
}

/** Imports saved before this was handled: clearer placeholder text, and old photos no longer count as waiting for a reply. */
function tidyImported(db: DB): void {
  const connectedAt = Date.parse(db.settings.whatsapp?.connectedAt ?? "");
  for (const m of db.messages) {
    if (m.channel !== "whatsapp") continue;
    if (m.text === "[errors message]" || m.text === "[photo or file message]") m.text = NOT_SHARED;
    const placeholder = m.text === NOT_SHARED || /^\[\w+ message\]$/.test(m.text);
    if (placeholder && m.status === "needs_reply" && Date.parse(m.at) < connectedAt) m.status = "info";
  }
}

/** The coach's reply from the WhatsApp Business app on their phone: saved to that client's timeline. */
function saveOwnMessage(db: DB, to: string | undefined, m: WaMessage, live: boolean): boolean {
  if (!to) return false;
  const contact = findByHandle(db, "whatsapp", to);
  if (!contact?.isClient) return false;
  if (db.messages.some((x) => x.externalId === m.id)) return false;
  if (live) db.messages.filter((x) => x.clientId === contact.id && x.status === "needs_reply").forEach((x) => (x.status = "replied"));
  db.messages.push({
    id: uid("wa_"),
    clientId: contact.id,
    channel: "whatsapp",
    direction: "out",
    text: textOf(m),
    at: new Date(Number(m.timestamp) * 1000).toISOString(),
    status: "info",
    externalId: m.id,
  });
  return true;
}

/** One past message from the Business app, kept only if this person is a client. */
function saveHistory(db: DB, who: string | undefined, m: WaMessage): boolean {
  if (!who) return false;
  const contact = findByHandle(db, "whatsapp", who);
  if (!contact?.isClient) return false;
  const fromClient = Boolean(m.from_user_id) || (m.from !== undefined && !m.to && findByHandle(db, "whatsapp", m.from)?.id === contact.id);
  if (!fromClient) return saveOwnMessage(db, who, m, false);
  if (db.messages.some((x) => x.externalId === m.id)) return false;
  db.messages.push({
    id: uid("wh_"),
    clientId: contact.id,
    channel: "whatsapp",
    direction: "in",
    text: textOf(m),
    at: new Date(Number(m.timestamp) * 1000).toISOString(),
    status: "info",
    externalId: m.id,
  });
  return true;
}
