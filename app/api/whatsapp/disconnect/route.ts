import { isTeamAdmin, readDB, updateDB } from "@/lib/store";
import { waUnsubscribe } from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

/** Forget the connected WhatsApp number. Messages already in GainsTalk stay. */
export async function POST() {
  if (!(await isTeamAdmin())) return Response.json({ error: "Only the team admin can do this." }, { status: 403 });
  const conn = (await readDB()).settings.whatsapp;
  if (conn) await waUnsubscribe(conn).catch(() => undefined);
  await updateDB((db) => {
    delete db.settings.whatsapp;
  });
  return Response.json({ ok: true });
}
