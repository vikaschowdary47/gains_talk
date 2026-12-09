import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { makeSession } from "@/lib/auth";
import { googleSignIn, recordLoginAttempt, tooManyLoginAttempts } from "@/lib/accounts";
import { GOOGLE_COOKIE, decodePending, finishSignIn } from "@/lib/google";
import { readDB, writeDB } from "@/lib/store";
import { withSession } from "@/lib/session-cookie";
import { sendSignupEmails } from "@/lib/account-emails";

export const dynamic = "force-dynamic";

/** Google sends people back here. Log them in, or create their account. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const jar = await cookies();
  const pending = decodePending(jar.get(GOOGLE_COOKIE)?.value);
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";

  const fail = (message: string) => {
    const back = new URL(pending?.invite ? `/join/${pending.invite}` : "/login", req.url);
    back.searchParams.set("error", message);
    const res = NextResponse.redirect(back, 303);
    res.cookies.set(GOOGLE_COOKIE, "", { path: "/api/auth/google", maxAge: 0 });
    return res;
  };

  // The state must match what this browser started with, or someone else started the sign-in.
  const state = url.searchParams.get("state");
  if (!pending || !state || state !== pending.state) return fail("Google sign-in expired. Try again.");
  if (url.searchParams.get("error")) return fail("Google sign-in was cancelled.");
  const code = url.searchParams.get("code");
  if (!code) return fail("Google sign-in didn't finish. Try again.");
  if (await tooManyLoginAttempts("", ip)) return fail("Too many tries. Wait 15 minutes, then try again.");

  try {
    return await finish(req, code, pending, ip, fail);
  } catch (err) {
    // Never a blank error page: log the real reason for Vercel's logs, show a plain message.
    console.error("google sign-in failed:", err instanceof Error ? err.message : err);
    return fail("Couldn't sign you in with Google. Try again in a minute.");
  }
}

async function finish(
  req: Request,
  code: string,
  pending: NonNullable<ReturnType<typeof decodePending>>,
  ip: string,
  fail: (message: string) => NextResponse,
) {
  const profile = await finishSignIn(req, code, pending.verifier);
  if ("error" in profile) {
    await recordLoginAttempt("", ip, false);
    return fail(profile.error);
  }

  const r = await googleSignIn(profile, pending.invite, pending.visit);
  if (!r.id || !r.teamId) return fail(r.error ?? "Couldn't sign you in.");
  await recordLoginAttempt(profile.email, ip, true);

  let dest = pending.next;
  if (r.isNew && r.teamId === r.id) {
    // A brand-new account: make their workspace with their name on it, then set up.
    const db = await readDB(r.teamId);
    db.settings.coachName = profile.name.split(" ")[0] || db.settings.coachName;
    await writeDB(db);
    dest = "/welcome";
    await sendSignupEmails(req, { id: r.id, email: profile.email, name: profile.name.split(" ")[0] }, { verify: false });
  } else if (r.isNew) {
    dest = "/today";
    await sendSignupEmails(req, { id: r.id, email: profile.email, name: profile.name.split(" ")[0] }, { verify: false, team: "your team" });
  }
  const res = withSession(NextResponse.redirect(new URL(dest, req.url), 303), await makeSession(r.id));
  res.cookies.set(GOOGLE_COOKIE, "", { path: "/api/auth/google", maxAge: 0 });
  return res;
}
