import { canEdit, readDB, updateDB } from "@/lib/store";
import { sendReply } from "@/lib/send";
import { isSampleContact } from "@/lib/seed";
import { detectPromise } from "@/lib/promises";
import { enforceStyle } from "@/lib/style";
import { uid } from "@/lib/util";

export const dynamic = "force-dynamic";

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
    const out = {
      id: uid("m_"),
      clientId: msg.clientId,
      channel,
      direction: "out" as const,
      text,
      at: new Date().toISOString(),
      status: "info" as const,
      ...(sender?.memberId ? { sentBy: sender.memberId } : {}),
    };
    const externalId = "externalId" in result && result.externalId ? result.externalId : undefined;
    const saved = {
      ...out,
      sentVia: result.via,
      ...("error" in result && result.error ? { sendError: result.error } : {}),
      ...(externalId ? { externalId } : {}),
    };
    // Instagram echoes every sent DM back to the webhook, sometimes before this save lands.
    // If the echo got here first, keep that one message and fill in the details instead of adding a twin.
    const echo = result.via === "api"
      ? fresh.messages.find(
          (x) => x.clientId === msg.clientId && x.direction === "out" && !x.sentVia &&
            ((externalId && x.externalId === externalId) ||
              (x.text.trim() === text.trim() && Math.abs(Date.parse(x.at) - Date.parse(out.at)) < 10 * 60_000)),
        )
      : undefined;
    if (echo) Object.assign(echo, { ...saved, id: echo.id, at: echo.at });
    else fresh.messages.push(saved);
    const p = detectPromise(fresh, out);
    if (p) fresh.promises.push(p);
    return p;
  });

  return Response.json({ ok: true, text, ...result, promise });
}

/** The app this client last messaged from (Instagram, WhatsApp...), else their first saved handle. */
function replyChannelFor(db: Awaited<ReturnType<typeof readDB>>, clientId: string) {
  const last = [...db.messages].reverse().find((m) => m.clientId === clientId && m.direction === "in" && m.channel !== "checkin");
  const contact = db.contacts.find((c) => c.id === clientId);
  return last?.channel ?? contact?.handles[0]?.channel ?? "texts";
}
