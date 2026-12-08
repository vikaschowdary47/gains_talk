import { NextResponse } from "next/server";
import { personByEmail, recordLoginAttempt, tooManyLoginAttempts } from "@/lib/accounts";
import { sendResetEmail } from "@/lib/account-emails";

export const dynamic = "force-dynamic";

/**
 * "Forgot password": email a reset link. The answer is the same whether or not
 * the email has an account, so this can't be used to find out who's signed up.
 */
export async function POST(req: Request) {
  const form = await req.formData();
  const email = String(form.get("email") ?? "").trim();
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  const done = new URL("/forgot", req.url);
  done.searchParams.set("sent", "1");

  if (!email || (await tooManyLoginAttempts(`reset:${email}`, ip))) return NextResponse.redirect(done, 303);
  await recordLoginAttempt(`reset:${email}`, ip, false);
  const person = await personByEmail(email);
  if (person) await sendResetEmail(req, person);
  return NextResponse.redirect(done, 303);
}
