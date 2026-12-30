import { canEdit, readDB, updateDB } from "@/lib/store";
import { deleteFiles } from "@/lib/db/files";
import { sendReply } from "@/lib/send";
import { isSampleContact } from "@/lib/seed";
import { recordSent } from "@/lib/outgoing";
import { enforceStyle } from "@/lib/style";

export const dynamic = "force-dynamic";

/** Delete one message from the GainsTalk inbox (not from Instagram or WhatsApp). */
export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const db = await readDB();
  const msg = db.messages.find((m) => m.id === id);
  if (!msg) return Response.json({ error: "Message not found" }, { status: 404 });
  if (!canEdit(db, msg.clientId)) return Response.json({ error: "This client is handled by another coach." }, { status: 403 });
  await updateDB((fresh) => {
    fresh.messages = fresh.messages.filter((m) => m.id !== id);
  });
  if (msg.photos?.length && db.teamId) await deleteFiles(db.teamId, msg.photos);
  return Response.json({ ok: true });
}

/** Send or skip a client message. Nothing is sent without this explicit call. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => ({}))) as { action?: "send" | "skip"; text?: string };
  const db = await readDB();
  const msg = db.messages.find((m) => m.id === id);
  if (!msg) return Response.json({ error: "Message not found" }, { status: 404 });
  const contact = db.contacts.find((c) => c.id === msg.clientId);
  if (!contact) return Response.json({ error: "Client not found" }, { status: 404 });
  // Checked before anything is sent: team coaches only answer their own clients.
  if (!canEdit(db, contact.id)) return Response.json({ error: "This client is handled by another coach." }, { status: 403 });

  if (body.action === "skip") {
    await updateDB((fresh) => {
      const m = fresh.messages.find((x) => x.id === id);
      if (m) m.status = "skipped";
    });
    return Response.json({ ok: true });
  }

  if (body.action !== "send" || !body.text?.trim()) {
    return Response.json({ error: "Send needs the reply text" }, { status: 400 });
  }

  let text = enforceStyle(body.text, db.settings.style, db.settings.coachName);
  // Team rule: sign replies with the name of the coach who sent them.
  const sender = db.access;
  if (db.settings.team?.signReplies && sender?.role === "coach" && sender.name) text = `${text}\n– ${sender.name.split(" ")[0]}`;
  // Test messages and sample clients have made-up numbers: mark as replied, send nothing.
  // A message that really came in from a platform (it has the platform's id) is answered for real,
  // even if the coach linked it to a sample client.
  const fake = msg.demo || (isSampleContact(contact) && !msg.externalId);
  // A check-in came through GainsTalk's link; answer on the app the client usually messages from.
  const channel = msg.channel === "checkin" ? replyChannelFor(db, contact.id) : msg.channel;
  const result = fake ? { via: "demo" as const } : await sendReply(contact, channel, text, db);

  const promise = await updateDB((fresh) => {
    const m = fresh.messages.find((x) => x.id === id);
    if (m) {
      m.status = "replied";
      m.repliedWith = text;
    }
    return recordSent(fresh, { clientId: msg.clientId, channel, text, result, sentBy: sender?.memberId ?? undefined });
  });

  return Response.json({ ok: true, text, ...result, promise });
}

/** The app this client last messaged from (Instagram, WhatsApp...), else their first saved handle. */
function replyChannelFor(db: Awaited<ReturnType<typeof readDB>>, clientId: string) {
  const last = [...db.messages].reverse().find((m) => m.clientId === clientId && m.direction === "in" && m.channel !== "checkin");
  const contact = db.contacts.find((c) => c.id === clientId);
  return last?.channel ?? contact?.handles[0]?.channel ?? "texts";
}
