import { track } from "@/lib/analytics";

export const dynamic = "force-dynamic";

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|pingdom|monitor/i;

/** Landing page visit beacons. Public, tiny, and ignores bots. Never fails loudly. */
export async function POST(req: Request) {
  if (BOT.test(req.headers.get("user-agent") ?? "")) return new Response(null, { status: 204 });
  const text = await req.text().catch(() => "");
  if (text.length > 2000) return new Response(null, { status: 413 });
  try {
    await track(JSON.parse(text), req.headers.get("x-vercel-ip-country") ?? "");
  } catch (err) {
    // Analytics must never break the page, but a broken tracker should show up in the logs.
    console.error("track failed:", err instanceof Error ? err.message : err);
  }
  return new Response(null, { status: 204 });
}
