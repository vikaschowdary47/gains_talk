import { NextResponse } from "next/server";
import { SHORT_LINKS } from "./analytics";

/**
 * Send a short link (gainstalk.com/s, /yt, /ig, /tt) to the landing page with
 * its source attached. Add ?c=video-name to tell individual videos apart.
 */
export function shortLinkRedirect(req: Request, code: string): NextResponse {
  const link = SHORT_LINKS[code];
  const from = new URL(req.url);
  const to = new URL("/coaches", req.url);
  if (link) {
    to.searchParams.set("utm_source", link.source);
    to.searchParams.set("utm_medium", link.medium);
  }
  const campaign = from.searchParams.get("c");
  if (campaign) to.searchParams.set("utm_campaign", campaign.slice(0, 80));
  return NextResponse.redirect(to, 307);
}
