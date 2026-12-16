import { isTeamAdmin, updateDB } from "@/lib/store";
import { avatarFor, initialsOf, uid } from "@/lib/util";

export const dynamic = "force-dynamic";

/** Make the picked WhatsApp contacts clients. Only their messages are read from now on. */
export async function POST(req: Request) {
  if (!(await isTeamAdmin())) return Response.json({ error: "Only the team admin can do this." }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { ids?: unknown };
  const ids = new Set(Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === "string").slice(0, 2000) : []);
  if (!ids.size) return Response.json({ error: "Pick at least one person." }, { status: 400 });
  const added = await updateDB((db) => {
    const picked = db.pending.filter((p) => ids.has(p.id) && p.handle.channel === "whatsapp");
    const since = new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" });
    for (const p of picked) {
      db.contacts.push({ id: uid("c_"), name: p.name, initials: initialsOf(p.name), avatar: avatarFor(p.name), handles: [p.handle], isClient: true, goals: [], since });
    }
    db.pending = db.pending.filter((p) => !picked.includes(p));
    return picked.length;
  });
  return Response.json({ ok: true, added });
}
