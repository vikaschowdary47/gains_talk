import { NextResponse } from "next/server";
import { makeSession, passwordMatches, safeNext } from "@/lib/auth";
import { withSession } from "@/lib/session-cookie";
import { checkLogin, recordLoginAttempt, tooManyLoginAttempts } from "@/lib/accounts";
import { OWNER } from "@/lib/coach-context";

export const dynamic = "force-dynamic";

/** Coaches sign in with email and password; the owner can leave email blank and use APP_PASSWORD. */
export async function POST(req: Request) {
  const form = await req.formData();
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  const next = safeNext(String(form.get("next") ?? ""));

  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  const back = (error: string) => {
    const url = new URL("/login", req.url);
    url.searchParams.set("error", error);
    if (next !== "/") url.searchParams.set("next", next);
    if (email) url.searchParams.set("email", email);
    return NextResponse.redirect(url, 303);
  };

  if (await tooManyLoginAttempts(email, ip)) return back("locked");

  let coach: string | null = null;
  if (email) coach = await checkLogin(email, password);
  if (!coach && (await passwordMatches(password))) coach = OWNER;
  await recordLoginAttempt(email, ip, !!coach);

  if (!coach) {
    await new Promise((r) => setTimeout(r, 800)); // slow down guessing
    return back("1");
  }

  return withSession(NextResponse.redirect(new URL(next, req.url), 303), await makeSession(coach));
}
