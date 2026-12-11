import crypto from "node:crypto";
import { db } from "@/lib/db/client";
import { decryptSecret, encryptSecret } from "@/lib/db/secrets";
import { IG_RENEW_WITHIN_DAYS, igRenewToken } from "@/lib/instagram";

export const dynamic = "force-dynamic";

/**
 * Daily (vercel.json): renew Instagram tokens that run out within IG_RENEW_WITHIN_DAYS.
 * Instagram Login tokens last 60 days; without this, coaches would silently stop
 * getting DMs. Vercel calls it with "Authorization: Bearer <CRON_SECRET>".
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const given = req.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  if (!secret || given.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected))) {
    return new Response("Unauthorized", { status: 401 });
  }

  const sql = db();
  const due = await sql<{ team_id: string; access_token_encrypted: string }[]>`
    select team_id, access_token_encrypted from instagram_connections
    where expires_at is not null and expires_at < now() + make_interval(days => ${IG_RENEW_WITHIN_DAYS})
  `;
  let renewed = 0;
  const failed: string[] = [];
  for (const row of due) {
    const token = decryptSecret(row.access_token_encrypted);
    // Only Instagram Login tokens ("IG...") can be renewed this way.
    if (!token?.startsWith("IG")) continue;
    try {
      const fresh = await igRenewToken(token);
      await sql`
        update instagram_connections
        set access_token_encrypted = ${encryptSecret(fresh.token)}, expires_at = ${fresh.expiresAt}
        where team_id = ${row.team_id}
      `;
      renewed++;
    } catch (err) {
      // Usually the coach removed GainsTalk in Instagram or the token already ran out: they need to reconnect.
      failed.push(row.team_id);
      console.error("instagram token renewal failed:", row.team_id, err instanceof Error ? err.message : err);
    }
  }
  return Response.json({ due: due.length, renewed, failed: failed.length });
}
