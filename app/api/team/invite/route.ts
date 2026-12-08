import { createInvite } from "@/lib/accounts";
import { currentMember } from "@/lib/store";

export const dynamic = "force-dynamic";

/**
 * Make a one-time invite link.
 *   kind "team":    a team admin adds a coach to their team.
 *   kind "account": the GainsTalk owner invites someone to start their own account.
 */
export async function POST(req: Request) {
  const { kind } = (await req.json().catch(() => ({}))) as { kind?: string };
  const me = await currentMember();
  if (!me) return Response.json({ error: "Log in first." }, { status: 401 });
  if (kind === "account" && !me.platformOwner) return Response.json({ error: "Only the GainsTalk owner can invite new accounts." }, { status: 403 });
  if (kind !== "account" && me.teamRole !== "admin") return Response.json({ error: "Only the team admin can add coaches." }, { status: 403 });
  const invite = await createInvite(me.id, kind === "account" ? null : me.teamId);
  const base = (process.env.APP_URL || new URL(req.url).origin).replace(/\/$/, "");
  return Response.json({ ok: true, url: `${base}/join/${invite.code}` });
}
