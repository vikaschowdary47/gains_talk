import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, validSession } from "@/lib/auth";

/** Pages and endpoints anyone can reach. Everything else needs the owner login. */
const PUBLIC_PAGES = [
  "/s",
  "/yt",
  "/ig",
  "/tt",
  "/coaches",
  "/login",
  "/signup",
  "/forgot",
  "/reset",
  "/join",
  "/checkin",
  "/privacy",
  "/terms",
  "/data-deletion",
  "/about",
];
// /api/cron/ checks its own CRON_SECRET instead of a login.
const PUBLIC_API = [
  "/api/track",
  "/api/login",
  "/api/signup",
  "/api/auth/google",
  "/api/password/",
  "/api/email/verify/",
  "/api/join",
  "/api/checkin/",
  "/api/leads",
  "/api/webhooks/",
  "/api/intake/",
  "/api/cron/",
];

function isPublic(path: string): boolean {
  if (PUBLIC_PAGES.some((p) => path === p || path.startsWith(`${p}/`)))
    return true;
  return PUBLIC_API.some((p) =>
    p.endsWith("/")
      ? path.startsWith(p)
      : path === p || path.startsWith(`${p}/`),
  );
}

export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (isPublic(pathname)) return NextResponse.next();
  if (await validSession(req.cookies.get(SESSION_COOKIE)?.value))
    return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Log in first." }, { status: 401 });
  }
  // Visitors to gainstalk.com see the coaches page, not the app.
  if (pathname === "/")
    return NextResponse.redirect(new URL("/coaches", req.url));
  const login = new URL("/login", req.url);
  login.searchParams.set("next", pathname + search);
  return NextResponse.redirect(login);
}

export const config = {
  // Every API route (including /api/files/photo.jpg), plus pages. Skips Next's own
  // files and static assets with a file extension (icons, manifest).
  matcher: [
    "/api/:path*",
    "/((?!_next/static|_next/image|.*\\.[a-zA-Z0-9]+$).*)",
  ],
};
