import { teamMembers } from "@/lib/accounts";
import { currentMember, updateDB } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Team admin: choose which coach handles a client (null = the admin handles them). */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const me = await currentMember();
  if (me?.teamRole !== "admin") return Response.json({ error: "Only the team admin can assign clients." }, { status: 403 });
  const { coachId } = (await req.json().catch(() => ({}))) as { coachId?: string | null };
  if (coachId) {
    const coach = (await teamMembers(me.teamId)).find((m) => m.id === coachId && m.teamRole === "coach");
    if (!coach) return Response.json({ error: "That coach isn't on your team." }, { status: 400 });
  }
  const ok = await updateDB((db) => {
    const c = db.contacts.find((x) => x.id === id);
    if (!c) return false;
    if (coachId) c.coachId = coachId;
    else delete c.coachId;
    return true;
  });
  return ok ? Response.json({ ok: true }) : Response.json({ error: "Client not found." }, { status: 404 });
}
