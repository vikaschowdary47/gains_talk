import { NextResponse } from "next/server";
import { makeSession } from "@/lib/auth";
import { redeemInvite } from "@/lib/accounts";
import { readDB } from "@/lib/store";
import { withSession } from "@/lib/session-cookie";

export const dynamic = "force-dynamic";

/**
 * Someone accepts an invite. A team invite adds them as a coach and they land on
 * their clients. Any other invite creates their own account and empty workspace.
 */
export async function POST(req: Request) {
  const form = await req.formData();
  const code = String(form.get("code") ?? "");
  const name = String(form.get("name") ?? "");
  const email = String(form.get("email") ?? "");
  const password = String(form.get("password") ?? "");
  const r = await redeemInvite(code, name, email, password);
  if (!r.id) {
    const back = new URL(`/join/${encodeURIComponent(code)}`, req.url);
    back.searchParams.set("error", r.error ?? "Something went wrong.");
    if (name) back.searchParams.set("name", name);
    if (email) back.searchParams.set("email", email);
    return NextResponse.redirect(back, 303);
  }
  if (r.teamId !== r.id) {
    return withSession(NextResponse.redirect(new URL("/today", req.url), 303), await makeSession(r.id));
  }
  // Create their empty workspace now, with their name on it.
  const db = await readDB(r.teamId);
  db.settings.coachName = name.trim().split(/\s+/)[0] || db.settings.coachName;
  const { writeDB } = await import("@/lib/store");
  await writeDB(db);
  return withSession(NextResponse.redirect(new URL("/welcome", req.url), 303), await makeSession(r.id));
}
