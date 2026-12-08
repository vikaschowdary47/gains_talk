import { adminSignedIn, updateDB } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Team admin: turn the team rules on or off. */
export async function POST(req: Request) {
  if (!(await adminSignedIn())) return Response.json({ error: "Only the team admin can change this." }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { signReplies?: unknown; coachesSeeAllClients?: unknown };
  const team = await updateDB((db) => {
    const t = { signReplies: false, coachesSeeAllClients: false, ...db.settings.team };
    if (typeof body.signReplies === "boolean") t.signReplies = body.signReplies;
    if (typeof body.coachesSeeAllClients === "boolean") t.coachesSeeAllClients = body.coachesSeeAllClients;
    db.settings.team = t;
    return t;
  });
  return Response.json({ ok: true, team });
}
