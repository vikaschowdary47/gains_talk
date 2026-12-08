import { COUNTRIES } from "@/lib/countries";
import { updateDB } from "@/lib/store";
import { NotAllowed } from "@/lib/db/workspace";

export const dynamic = "force-dynamic";

/** Set a client's country (the admin, or the coach who handles them). Empty clears it. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const { country } = (await req.json().catch(() => ({}))) as { country?: string };
  const code = (country ?? "").toUpperCase();
  if (code && !COUNTRIES[code]) return Response.json({ error: "Unknown country." }, { status: 400 });
  try {
    const ok = await updateDB((db) => {
      const c = db.contacts.find((x) => x.id === id);
      if (!c) return false;
      if (code) c.country = code;
      else delete c.country;
      return true;
    });
    return ok ? Response.json({ ok: true }) : Response.json({ error: "Client not found." }, { status: 404 });
  } catch (e) {
    if (e instanceof NotAllowed) return Response.json({ error: "This client isn't yours." }, { status: 403 });
    throw e;
  }
}
