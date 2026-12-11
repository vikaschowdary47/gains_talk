import { isTeamAdmin, updateDB } from "@/lib/store";
import { cleanForm } from "@/lib/checkin";

export const dynamic = "force-dynamic";

/** Save the weekly check-in form (team admin only). */
export async function POST(req: Request) {
  if (!(await isTeamAdmin())) return Response.json({ error: "Only the team admin can change the check-in form." }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { form?: unknown };
  const form = cleanForm(body.form);
  await updateDB((db) => {
    db.settings.checkinForm = form;
  });
  return Response.json({ ok: true, form });
}
