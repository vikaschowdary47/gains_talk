import { isTeamAdmin } from "@/lib/store";
import { resetDB } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Start over with the demo data (and onboarding). */
export async function POST() {
  if (!(await isTeamAdmin())) return Response.json({ error: "Only the team admin can do this." }, { status: 403 });
  await resetDB();
  return Response.json({ ok: true });
}
