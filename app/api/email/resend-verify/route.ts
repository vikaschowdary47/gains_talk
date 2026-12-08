import { currentMember } from "@/lib/store";
import { recordLoginAttempt, tooManyLoginAttempts } from "@/lib/accounts";
import { sendVerifyEmail } from "@/lib/account-emails";

export const dynamic = "force-dynamic";

/** Send the confirm-your-email link again. */
export async function POST(req: Request) {
  const me = await currentMember();
  if (!me || me.platformOwner) return Response.json({ error: "Log in first." }, { status: 401 });
  if (me.emailVerified) return Response.json({ ok: true, already: true });
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  if (await tooManyLoginAttempts(`verify:${me.id}`, ip)) return Response.json({ error: "Sent a few already. Check your inbox and spam folder." }, { status: 429 });
  await recordLoginAttempt(`verify:${me.id}`, ip, false);
  const ok = await sendVerifyEmail(req, me);
  return ok ? Response.json({ ok: true }) : Response.json({ error: "Couldn't send the email. Try again later." }, { status: 502 });
}
