import { shortLinkRedirect } from "@/lib/short-links";

export const dynamic = "force-dynamic";

/** gainstalk.com/ig: tags where the visitor came from, then opens the landing page. */
export function GET(req: Request) {
  return shortLinkRedirect(req, "ig");
}
