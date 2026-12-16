import { isTeamAdmin, readDB, updateDB } from "@/lib/store";
import { historyAvailable, requestSync } from "@/lib/whatsapp";
import { logHook } from "@/lib/hooklog";

export const dynamic = "force-dynamic";

/**
 * Bring in past chats (up to 6 months) from the WhatsApp Business app.
 * Meta allows this once, within 24 hours of connecting, so the coach picks
 * clients first: only chats with clients are kept.
 */
export async function POST() {
  if (!(await isTeamAdmin())) return Response.json({ error: "Only the team admin can do this." }, { status: 403 });
  const db = await readDB();
  const conn = db.settings.whatsapp;
  if (!conn) return Response.json({ error: "Connect WhatsApp first." }, { status: 400 });
  if (!historyAvailable(conn)) {
    return Response.json({ error: conn.historySyncAt ? "Past chats were already asked for." : "WhatsApp only shares past chats in the first 24 hours after connecting." }, { status: 400 });
  }
  if (!db.contacts.some((c) => c.isClient && c.handles.some((h) => h.channel === "whatsapp"))) {
    return Response.json({ error: "Pick your WhatsApp clients first. Only their chats are brought in." }, { status: 400 });
  }
  const r = await requestSync(conn, "history");
  if (!r.ok) return Response.json({ error: `WhatsApp didn't accept the request: ${r.error}` }, { status: 400 });
  await updateDB((d) => {
    if (d.settings.whatsapp) d.settings.whatsapp.historySyncAt = new Date().toISOString();
    logHook(d, "whatsapp", true, "Asked WhatsApp for past chats. Keep the WhatsApp Business app open on your phone; it can take a few minutes.");
  });
  return Response.json({ ok: true });
}
