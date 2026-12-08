import { removeMember } from "@/lib/accounts";
import { currentMember } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Team admin: take a coach off the team. Their clients go back to the admin, history kept. */
export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const me = await currentMember();
  if (me?.teamRole !== "admin") return Response.json({ error: "Only the team admin can remove coaches." }, { status: 403 });
  const ok = await removeMember(me.teamId, id);
  return ok ? Response.json({ ok: true }) : Response.json({ error: "Not on your team." }, { status: 404 });
}
