import { NextResponse } from "next/server";
import { markEmailVerified, useEmailToken } from "@/lib/accounts";

export const dynamic = "force-dynamic";

/** The "Confirm my email" link. */
export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const coachId = await useEmailToken(token, "verify_email");
  if (coachId) await markEmailVerified(coachId);
  const dest = new URL("/today", req.url);
  dest.searchParams.set("email", coachId ? "verified" : "link-expired");
  return NextResponse.redirect(dest, 303);
}
