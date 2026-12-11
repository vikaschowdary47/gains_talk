import { isTeamAdmin, readDB, updateDB } from "@/lib/store";
import { MAX_ROWS, STAT_FIELDS, importRows, previewMatches } from "@/lib/sheet-import";
import type { SheetRow } from "@/lib/sheet-import";

export const dynamic = "force-dynamic";

/**
 * Import past check-ins from a spreadsheet the coach uploaded.
 * { preview: true, people } only says which people already are clients.
 */
export async function POST(req: Request) {
  if (!(await isTeamAdmin())) return Response.json({ error: "Only the team admin can import clients." }, { status: 403 });
  const body = (await req.json().catch(() => null)) as
    | { preview: true; people: { name?: string; email?: string }[] }
    | { preview?: false; rows: SheetRow[]; createMissing?: boolean }
    | null;
  if (!body) return Response.json({ error: "Couldn't read the import." }, { status: 400 });

  if (body.preview) {
    const people = (Array.isArray(body.people) ? body.people : []).slice(0, MAX_ROWS).map((p) => ({ name: String(p?.name ?? "").slice(0, 120), email: String(p?.email ?? "").slice(0, 200) }));
    return Response.json({ matches: previewMatches(await readDB(), people) });
  }

  const rows = (Array.isArray(body.rows) ? body.rows : []).slice(0, MAX_ROWS).map((r): SheetRow => ({
    name: typeof r?.name === "string" ? r.name.slice(0, 120) : undefined,
    email: typeof r?.email === "string" ? r.email.slice(0, 200) : undefined,
    at: String(r?.at ?? ""),
    unit: r?.unit === "kg" ? "kg" : "lb",
    values: Object.fromEntries(STAT_FIELDS.flatMap((f) => (typeof r?.values?.[f] === "number" ? [[f, r.values[f]]] : []))),
    notes: (Array.isArray(r?.notes) ? r.notes : []).slice(0, 20).map((n) => ({ label: String(n?.label ?? ""), text: String(n?.text ?? "") })),
  }));
  if (rows.length === 0) return Response.json({ error: "No rows to import." }, { status: 400 });

  const result = await updateDB((db) => importRows(db, rows, Boolean(body.createMissing)));
  return Response.json({ ok: true, ...result });
}
