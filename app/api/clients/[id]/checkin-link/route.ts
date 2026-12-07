import { checkinInvite, checkinUrl } from "@/lib/checkin";
import { readDB, writeDB } from "@/lib/store";

export const dynamic = "force-dynamic";

/** The client's check-in link and a ready-to-send message with it. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const db = await readDB();
  const client = db.contacts.find((c) => c.id === id && c.isClient);
  if (!client) return Response.json({ error: "Client not found" }, { status: 404 });
  const had = Boolean(client.checkinToken);
  const url = await checkinUrl(db, client, new URL(req.url).origin);
  if (!had) await writeDB(db);
  return Response.json({ ok: true, url, message: checkinInvite(client, url) });
}
