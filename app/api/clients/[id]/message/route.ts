import { canEdit, readDB, updateDB } from "@/lib/store";
import { sendReply } from "@/lib/send";
import { isSampleContact } from "@/lib/seed";
import { enforceStyle } from "@/lib/style";
import { CHANNELS } from "@/lib/channels";
import { manualResult, recordSent, replyChannel, windowClosesAt } from "@/lib/outgoing";

export const dynamic = "force-dynamic";

/**
 * The Chat tab's message box: send this client a message any time.
 * It goes out on the app they last messaged from. Instagram, Messenger and WhatsApp only
 * let a business message someone within 24 hours of their last message; after that the
 * message is copied and their chat opens so the coach sends it from the app.
 * { to: "page" } sends it to the client's GainsTalk page instead (no time limit).
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => ({}))) as { text?: string; to?: "page" };
  if (!body.text?.trim()) return Response.json({ error: "Write a message first." }, { status: 400 });
  if (body.text.length > 2000) return Response.json({ error: "That message is too long (2,000 characters max)." }, { status: 400 });

  const db = await readDB();
  const contact = db.contacts.find((c) => c.id === id && c.isClient);
  if (!contact) return Response.json({ error: "Client not found" }, { status: 404 });
  if (!canEdit(db, contact.id)) return Response.json({ error: "This client is handled by another coach." }, { status: 403 });

  let text = enforceStyle(body.text, db.settings.style, db.settings.coachName);
  const sender = db.access;
  if (db.settings.team?.signReplies && sender?.role === "coach" && sender.name) text = `${text}\n– ${sender.name.split(" ")[0]}`;

  const picked = body.to === "page" ? "portal" : replyChannel(db, contact.id);
  const channel = picked === "checkin" ? "portal" : picked;
  if (channel === "portal" && !contact.checkinToken) {
    return Response.json({ error: "This client doesn't have their page yet. Open the Summary tab and send them their link first." }, { status: 400 });
  }

  const app = CHANNELS[channel]?.label ?? channel;
  const result = isSampleContact(contact)
    ? { via: "demo" as const }
    : windowClosesAt(db, contact.id, channel) === null
      ? manualResult(db, contact.id, channel, text, `${app} only lets apps message someone within 24 hours of their last message. It's copied: paste it in the ${app} chat that's opening.`)
      : await sendReply(contact, channel, text, db);

  const promise = await updateDB((fresh) => recordSent(fresh, { clientId: contact.id, channel, text, result, sentBy: sender?.memberId ?? undefined }));
  return Response.json({ ok: true, text, channel, ...result, promise });
}
