import { isTeamAdmin } from "@/lib/store";
import { updateDB } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Forget the connected Instagram account. Messages already in GainsTalk stay. */
export async function POST() {
  if (!(await isTeamAdmin())) return Response.json({ error: "Only the team admin can do this." }, { status: 403 });
  await updateDB((db) => {
    delete db.settings.instagram;
  });
  return Response.json({ ok: true });
}
