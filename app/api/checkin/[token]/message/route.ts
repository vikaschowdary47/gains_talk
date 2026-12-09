import { after } from "next/server";
import { checkinTarget, recordLoginAttempt, tooManyLoginAttempts } from "@/lib/accounts";
import { runAsTeam } from "@/lib/team-context";
import { updateDB } from "@/lib/store";
import { refreshBrief } from "@/lib/brief";
import { uid } from "@/lib/util";

export const dynamic = "force-dynamic";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * A client messages their coach from their own GainsTalk page. Public: the link
 * is the key. This is the channel that keeps working whatever Meta decides.
 */
export async function POST(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const target = await checkinTarget(token);
  if (!target) return Response.json({ error: "This link isn't valid anymore. Ask your coach for a new one." }, { status: 404 });

  const body = (await req.json().catch(() => ({}))) as { text?: string; email?: string };
  const text = (body.text ?? "").trim().slice(0, 4000);
  const email = (body.email ?? "").trim().toLowerCase();
  if (!text) return Response.json({ error: "Write a message first." }, { status: 400 });
  if (email && !EMAIL.test(email)) return Response.json({ error: "That email doesn't look right." }, { status: 400 });

  // A link could be shared or guessed at: limit how fast messages can arrive on it.
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  if (await tooManyLoginAttempts(`portal:${token}`, ip)) return Response.json({ error: "That's a lot of messages at once. Try again in a few minutes." }, { status: 429 });
  await recordLoginAttempt(`portal:${token}`, ip, false);

  return runAsTeam(target.team, async () => {
    const id = uid("m_");
    const ok = await updateDB((db) => {
      const client = db.contacts.find((c) => c.id === target.client && c.isClient);
      if (!client) return false;
      if (email && !client.email) client.email = email;
      db.messages.push({
        id,
        clientId: client.id,
        channel: "portal",
        direction: "in",
        text,
        at: new Date().toISOString(),
        status: "needs_reply",
      } as (typeof db.messages)[number]);
      return true;
    });
    if (!ok) return Response.json({ error: "Your coach isn't using this link anymore." }, { status: 410 });
    after(() => runAsTeam(target.team, () => refreshBrief(target.client).catch(() => false)));
    return Response.json({ ok: true, id });
  });
}
