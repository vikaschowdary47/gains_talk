import { NextResponse } from "next/server";
import { SESSION_COOKIE, SESSION_DAYS } from "./auth";

/** Put a login cookie on a response. */
export function withSession(res: NextResponse, token: string | null): NextResponse {
  if (token) {
    res.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_DAYS * 86400,
    });
  }
  return res;
}
