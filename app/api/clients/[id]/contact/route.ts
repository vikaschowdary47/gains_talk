import { updateDB } from "@/lib/store";
import { NotAllowed } from "@/lib/db/workspace";

export const dynamic = "force-dynamic";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Save a client's email and phone: the ways to reach them that don't depend on one app. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => ({}))) as { email?: string; phone?: string };
  const email = (body.email ?? "").trim().toLowerCase();
  const phone = (body.phone ?? "").trim();
  if (email && (!EMAIL.test(email) || email.length > 200)) return Response.json({ error: "That email doesn't look right." }, { status: 400 });
  if (phone && !/^\+?[\d\s().-]{6,24}$/.test(phone)) return Response.json({ error: "That phone number doesn't look right." }, { status: 400 });
  try {
    const ok = await updateDB((db) => {
      const c = db.contacts.find((x) => x.id === id);
      if (!c) return false;
      if (body.email !== undefined) {
        if (email) c.email = email;
        else delete c.email;
      }
      if (body.phone !== undefined) {
        if (phone) c.phone = phone;
        else delete c.phone;
      }
      return true;
    });
    return ok ? Response.json({ ok: true }) : Response.json({ error: "Client not found." }, { status: 404 });
  } catch (e) {
    if (e instanceof NotAllowed) return Response.json({ error: "This client isn't yours." }, { status: 403 });
    throw e;
  }
}
