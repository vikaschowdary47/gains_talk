import { NextResponse } from "next/server";
import { GOOGLE_COOKIE, encodePending, googleReady, safeNext, startSignIn } from "@/lib/google";

export const dynamic = "force-dynamic";

/** Start "Continue with Google". ?invite=<code> joins a team; ?next=/path is where to land. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  if (!googleReady()) {
    const back = new URL("/login", req.url);
    back.searchParams.set("error", "google-setup");
    return NextResponse.redirect(back);
  }
  const invite = url.searchParams.get("invite") || undefined;
  const visit = url.searchParams.get("v") ?? "";
  const { url: googleUrl, pending } = startSignIn(
    req,
    invite && /^[\w-]{6,64}$/.test(invite) ? invite : undefined,
    safeNext(url.searchParams.get("next")),
    /^[a-z0-9-]{16,40}$/i.test(visit) ? visit : undefined,
  );
  const res = NextResponse.redirect(googleUrl);
  res.cookies.set(GOOGLE_COOKIE, encodePending(pending), {
    httpOnly: true,
    secure: url.protocol === "https:",
    sameSite: "lax",
    path: "/api/auth/google",
    maxAge: 600,
  });
  return res;
}
