import { createInvite } from "@/lib/accounts";
import { ownerSignedIn } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Owner only: make a one-time link a coach uses to create their account. */
export async function POST(req: Request) {
  if (!(await ownerSignedIn())) return Response.json({ error: "Only the owner can invite coaches." }, { status: 403 });
  const invite = await createInvite();
  const base = (process.env.APP_URL || new URL(req.url).origin).replace(/\/$/, "");
  return Response.json({ ok: true, url: `${base}/join/${invite.code}` });
}
