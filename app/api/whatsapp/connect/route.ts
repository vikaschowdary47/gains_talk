import { isTeamAdmin, updateDB } from "@/lib/store";
import { logHook } from "@/lib/hooklog";
import { waConnect, whatsappSignupReady } from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

/** Channels → Connect WhatsApp: Meta's window finished; swap its code for the connection. */
export async function POST(req: Request) {
  if (!(await isTeamAdmin())) return Response.json({ error: "Only the team admin can do this." }, { status: 403 });
  if (!whatsappSignupReady()) return Response.json({ error: "WhatsApp isn't switched on in GainsTalk yet." }, { status: 400 });
  const body = (await req.json().catch(() => ({}))) as { code?: unknown; wabaId?: unknown; phoneId?: unknown; businessApp?: unknown };
  const code = typeof body.code === "string" ? body.code.trim() : "";
  if (!code || code.length > 2000) return Response.json({ error: "Meta didn't finish connecting. Try Connect WhatsApp again." }, { status: 400 });
  const str = (v: unknown) => (typeof v === "string" && /^\d{5,30}$/.test(v) ? v : undefined);

  try {
    const { conn, warnings } = await waConnect({ code, wabaId: str(body.wabaId), phoneId: str(body.phoneId), businessApp: body.businessApp === true });
    await updateDB((db) => {
      db.settings.whatsapp = conn;
      if (!db.settings.apps.includes("whatsapp")) db.settings.apps.push("whatsapp");
      logHook(db, "whatsapp", warnings.length === 0, `Connected ${conn.number ?? "your number"}${conn.businessApp ? " (still on your WhatsApp Business app)" : ""}. ${warnings.join(" ") || "Client messages now come here."}`);
    });
    return Response.json({ ok: true, number: conn.number, businessApp: conn.businessApp, warnings });
  } catch (e) {
    console.error("whatsapp connect failed:", e);
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
