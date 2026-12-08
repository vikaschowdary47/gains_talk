import { NextResponse } from "next/server";
import { makeSession } from "@/lib/auth";
import { setPassword, useEmailToken } from "@/lib/accounts";
import { withSession } from "@/lib/session-cookie";

export const dynamic = "force-dynamic";

/** Set a new password from an emailed link, sign out everywhere else, and log in here. */
export async function POST(req: Request) {
  const form = await req.formData();
  const token = String(form.get("token") ?? "");
  const password = String(form.get("password") ?? "");
  const back = (error: string) => {
    const url = new URL(`/reset/${encodeURIComponent(token)}`, req.url);
    url.searchParams.set("error", error);
    return NextResponse.redirect(url, 303);
  };
  if (password.length < 8) return back("Use a password with at least 8 characters.");
  if (password.length > 200) return back("That password is too long.");

  const coachId = await useEmailToken(token, "reset_password");
  if (!coachId) return back("This link has expired or was already used. Ask for a new one.");
  const r = await setPassword(coachId, password);
  if (r.error) return back(r.error);
  return withSession(NextResponse.redirect(new URL("/today?password=changed", req.url), 303), await makeSession(coachId));
}
