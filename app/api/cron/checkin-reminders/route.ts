import crypto from "node:crypto";
import { db } from "@/lib/db/client";
import { emails, sendEmail } from "@/lib/email";
import { readDB, updateDB } from "@/lib/store";
import { runAsTeam } from "@/lib/team-context";
import { firstName } from "@/lib/util";

export const dynamic = "force-dynamic";

/** "2026-12-13" and the weekday (0 = Sunday) in a time zone. */
function today(timeZone: string): { date: string; weekday: number } {
  const zone = (() => { try { new Intl.DateTimeFormat("en-US", { timeZone }); return timeZone; } catch { return "America/Chicago"; } })();
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", weekday: "short" }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return { date: `${get("year")}-${get("month")}-${get("day")}`, weekday: days.indexOf(get("weekday")) };
}

/**
 * Daily (vercel.json): on each coach's check-in day, email their clients a link to the
 * check-in form. Only clients with an email saved, at most once a day, and not if they
 * already checked in during the last two days. Vercel calls it with "Bearer <CRON_SECRET>".
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const given = req.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  if (!secret || given.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected))) {
    return new Response("Unauthorized", { status: 401 });
  }

  const teams = await db()<{ team_id: string }[]>`
    select team_id from workspaces where settings->'checkinForm'->>'reminders' = 'true'`;
  const base = (process.env.APP_URL || "https://www.gainstalk.com").replace(/\/$/, "");
  let sent = 0;

  for (const { team_id } of teams) {
    await runAsTeam(team_id, async () => {
      const data = await readDB();
      const form = data.settings.checkinForm;
      const now = today(data.settings.timeZone || "America/Chicago");
      if (!form?.reminders || form.day !== now.weekday) return;
      const coach = data.settings.coachName && !/^coach$/i.test(data.settings.coachName) ? data.settings.coachName : "your coach";
      const twoDaysAgo = new Date(Date.now() - 2 * 864e5).toISOString();

      const due = data.contacts.filter((c) =>
        c.isClient && !c.demo && c.email && c.checkinToken &&
        c.remindedAt?.slice(0, 10) !== now.date &&
        !data.messages.some((m) => m.clientId === c.id && m.channel === "checkin" && m.at > twoDaysAgo),
      );
      const reminded: string[] = [];
      for (const c of due) {
        const ok = await sendEmail(emails.checkinReminder(c.email!, firstName(c.name), coach, `${base}/checkin/${c.checkinToken}`));
        if (ok) reminded.push(c.id);
      }
      if (reminded.length) {
        await updateDB((fresh) => {
          for (const c of fresh.contacts) if (reminded.includes(c.id)) c.remindedAt = `${now.date}T00:00:00.000Z`;
        });
        sent += reminded.length;
      }
    });
  }
  return Response.json({ teams: teams.length, sent });
}
