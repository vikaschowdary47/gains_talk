import { ownerSignedIn } from "@/lib/store";
import { copyFromUpstash } from "@/lib/migrate/from-upstash";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Owner only: copy all data from the old Upstash store into Supabase. */
export async function POST(req: Request) {
  if (!(await ownerSignedIn())) return Response.json({ error: "Only the owner can do this." }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { overwrite?: boolean };
  try {
    const report = await copyFromUpstash({ overwrite: body.overwrite === true });
    return Response.json({ ok: true, report });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
