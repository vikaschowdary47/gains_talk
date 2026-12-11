import { readDB } from "@/lib/store";
import { needsReply } from "@/lib/queries";

export const dynamic = "force-dynamic";

/**
 * A cheap fingerprint of the inbox. Pages poll it and refresh only when it changes.
 * Also: how many clients are waiting for a reply, and the newest waiting message,
 * so the sidebar badge, tab title and "new message" pop-up stay current.
 */
export async function GET() {
  const db = await readDB();
  const last = db.messages.reduce((a, m) => (m.at > a ? m.at : a), "");
  const waiting = needsReply(db);
  const open = db.messages.filter((m) => m.status === "needs_reply").length;
  const stats = db.contacts.reduce((n, c) => n + (c.stats?.length ?? 0), 0);
  const newest = [...waiting].sort((a, b) => b.at.localeCompare(a.at))[0];
  const who = newest ? db.contacts.find((c) => c.id === newest.clientId) : undefined;
  return Response.json({
    v: `${db.messages.length}:${last}:${open}:${db.pending.length}:${db.contacts.length}:${stats}`,
    waiting: new Set(waiting.map((m) => m.clientId)).size,
    newest: newest && who ? { id: newest.id, clientId: who.id, name: who.name, text: newest.text.slice(0, 120), at: newest.at } : null,
  });
}
