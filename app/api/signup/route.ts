import { NextResponse } from "next/server";
import { makeSession } from "@/lib/auth";
import { recordLoginAttempt, signUp, tooManyLoginAttempts } from "@/lib/accounts";
import { readDB, writeDB } from "@/lib/store";
import { withSession } from "@/lib/session-cookie";
import { sendSignupEmails } from "@/lib/account-emails";

export const dynamic = "force-dynamic";

/** Anyone creates their own GainsTalk account with email and password. */
export async function POST(req: Request) {
  const form = await req.formData();
  const name = String(form.get("name") ?? "");
  const email = String(form.get("email") ?? "");
  const password = String(form.get("password") ?? "");
  const visit = String(form.get("v") ?? "");
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  const back = (error: string) => {
    const url = new URL("/signup", req.url);
    url.searchParams.set("error", error);
    if (name) url.searchParams.set("name", name);
    if (email) url.searchParams.set("email", email);
    return NextResponse.redirect(url, 303);
  };

  // Same slow-down as sign-in, so nobody can create accounts by the hundred.
  if (await tooManyLoginAttempts(`signup:${ip}`, ip)) return back("Too many tries. Wait 15 minutes, then try again.");
  const r = await signUp(name, email, password, visit);
  await recordLoginAttempt(`signup:${ip}`, ip, false);
  if (!r.id || !r.teamId) return back(r.error ?? "Something went wrong.");

  const db = await readDB(r.teamId);
  db.settings.coachName = name.trim().split(/\s+/)[0] || db.settings.coachName;
  await writeDB(db);
  await sendSignupEmails(req, { id: r.id, email, name: name.trim().split(/\s+/)[0] }, { verify: true });
  return withSession(NextResponse.redirect(new URL("/welcome", req.url), 303), await makeSession(r.id));
}
