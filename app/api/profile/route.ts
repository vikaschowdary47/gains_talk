import { NextResponse } from "next/server";
import { SESSION_COOKIE, makeSession } from "@/lib/auth";
import { changePassword, deleteAccount, recordLoginAttempt, tooManyLoginAttempts, updateName } from "@/lib/accounts";
import { deleteTeamFiles } from "@/lib/db/files";
import { withSession } from "@/lib/session-cookie";
import { currentMember } from "@/lib/store";

export const dynamic = "force-dynamic";

type Body =
  | { action: "name"; name?: string }
  | { action: "password"; current?: string; password?: string }
  | { action: "delete"; confirmEmail?: string };

/** The signed-in person's own account: name, password, delete. */
export async function POST(req: Request) {
  const me = await currentMember();
  if (!me) return NextResponse.json({ error: "Log in first." }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as Body;

  if (body.action === "name") {
    const r = await updateName(me.id, body.name ?? "");
    return r.error ? NextResponse.json(r, { status: 400 }) : NextResponse.json({ ok: true });
  }

  if (body.action === "password") {
    const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
    // Same limit as the login page, so this can't be used to guess the current password.
    if (await tooManyLoginAttempts(me.email, ip)) {
      return NextResponse.json({ error: "Too many tries. Wait 15 minutes and try again." }, { status: 429 });
    }
    const r = await changePassword(me.id, body.current ?? "", body.password ?? "");
    if (r.wrongCurrent) await recordLoginAttempt(me.email, ip, false);
    if (r.error) return NextResponse.json({ error: r.error }, { status: 400 });
    // Every other login was signed out; keep this one.
    return withSession(NextResponse.json({ ok: true }), await makeSession(me.id));
  }

  if (body.action === "delete") {
    if ((body.confirmEmail ?? "").trim().toLowerCase() !== me.email.toLowerCase()) {
      return NextResponse.json({ error: "Type your email exactly to confirm." }, { status: 400 });
    }
    const r = await deleteAccount(me);
    if (r.error) return NextResponse.json({ error: r.error }, { status: 400 });
    if (r.teamId) await deleteTeamFiles(r.teamId).catch((err) => console.error("delete files failed:", err));
    const res = NextResponse.json({ ok: true });
    res.cookies.set(SESSION_COOKIE, "", { path: "/", maxAge: 0 });
    return res;
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
