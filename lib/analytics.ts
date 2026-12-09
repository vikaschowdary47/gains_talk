import "server-only";
import { db } from "./db/client";

/**
 * First-party analytics for the landing page, stored in our own database.
 * No cookies, no third-party scripts, no names or emails: one row per visit,
 * keyed by a random id the visitor's browser makes for that visit.
 */

export const SECTIONS = ["hero", "demo", "compare", "faq", "close", "end"] as const;
export const CLICKS = ["start_free", "google", "email_signup", "login", "contact", "see_how"] as const;

/** Short links you can say out loud or put in a bio. Each one tags where the visitor came from. */
export const SHORT_LINKS: Record<string, { source: string; medium: string; label: string }> = {
  s: { source: "youtube", medium: "shorts", label: "Said in a YouTube Short" },
  yt: { source: "youtube", medium: "long-form", label: "YouTube channel link or video description" },
  ig: { source: "instagram", medium: "bio", label: "Instagram bio" },
  tt: { source: "tiktok", medium: "bio", label: "TikTok bio" },
};

const clean = (v: unknown, max = 60) =>
  typeof v === "string" ? v.toLowerCase().replace(/[^a-z0-9 _.\-]/g, "").trim().slice(0, max) : "";

/** Where a visit came from: tagged links first, otherwise the referring site. */
export function sourceOf(utmSource: string, referrer: string): string {
  if (utmSource) return utmSource;
  const host = referrer.replace(/^www\./, "");
  if (!host) return "direct";
  if (/(^|\.)(youtube\.com|youtu\.be)$/.test(host)) return "youtube";
  if (/(^|\.)instagram\.com$/.test(host)) return "instagram";
  if (/(^|\.)(facebook\.com|fb\.com|fb\.me)$/.test(host)) return "facebook";
  if (/(^|\.)tiktok\.com$/.test(host)) return "tiktok";
  if (/(^|\.)(t\.co|twitter\.com|x\.com)$/.test(host)) return "x";
  if (/(^|\.)linkedin\.com$|lnkd\.in$/.test(host)) return "linkedin";
  if (/(^|\.)google\./.test(host)) return "google";
  if (/(^|\.)(bing\.com|duckduckgo\.com)$/.test(host)) return "search";
  if (/(^|\.)gainstalk\.com$/.test(host)) return "direct";
  return host.slice(0, 60);
}

export interface TrackInput {
  id: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  referrer?: string;
  device?: string;
  scroll?: number;
  section?: string;
  click?: string;
  demo?: boolean;
  seconds?: number;
}

/** Create or update a visit. Values only ever grow (furthest scroll, more sections, more clicks). */
export async function track(t: TrackInput, country: string): Promise<void> {
  if (!/^[a-z0-9-]{16,40}$/i.test(t.id)) return;
  const referrer = clean(t.referrer, 80);
  const source = sourceOf(clean(t.utmSource, 40), referrer);
  const section = (SECTIONS as readonly string[]).includes(t.section ?? "") ? t.section! : "";
  const click = (CLICKS as readonly string[]).includes(t.click ?? "") ? t.click! : "";
  const scroll = Math.max(0, Math.min(100, Math.round(Number(t.scroll) || 0)));
  const seconds = Math.max(0, Math.min(3600, Math.round(Number(t.seconds) || 0)));
  const device = t.device === "mobile" ? "mobile" : t.device === "desktop" ? "desktop" : "";

  await db()`
    insert into landing_visits (id, source, medium, campaign, referrer, device, country, max_scroll, last_section, sections, clicks, demo_used, seconds)
    values (${t.id}, ${source}, ${clean(t.utmMedium, 40)}, ${clean(t.utmCampaign, 80)}, ${referrer}, ${device}, ${clean(country, 4).toUpperCase()},
            ${scroll}, ${section}, ${section ? [section] : []}, ${click ? [click] : []}, ${!!t.demo}, ${seconds})
    on conflict (id) do update set
      updated_at   = now(),
      max_scroll   = greatest(landing_visits.max_scroll, excluded.max_scroll),
      -- The furthest section down the page, whatever order the beacons arrive in.
      last_section = case when coalesce(array_position(${SECTIONS as unknown as string[]}::text[], excluded.last_section), 0)
                              > coalesce(array_position(${SECTIONS as unknown as string[]}::text[], landing_visits.last_section), 0)
                         then excluded.last_section else landing_visits.last_section end,
      sections     = case when excluded.last_section <> '' and not (excluded.last_section = any(landing_visits.sections))
                          then landing_visits.sections || excluded.last_section else landing_visits.sections end,
      clicks       = case when array_length(excluded.clicks, 1) > 0 and not (excluded.clicks[1] = any(landing_visits.clicks))
                          then landing_visits.clicks || excluded.clicks else landing_visits.clicks end,
      demo_used    = landing_visits.demo_used or excluded.demo_used,
      seconds      = greatest(landing_visits.seconds, excluded.seconds)
    where landing_visits.started_at > now() - interval '1 day'`;
}

/* ---------- The owner's stats page ---------- */

export interface LandingStats {
  days: number;
  visits: number;
  signups: number;
  medianSeconds: number;
  demoUsed: number;
  bySource: { source: string; medium: string; visits: number; startClicks: number; signups: number; reachedEnd: number }[];
  /** How many visits saw each section, in page order. */
  funnel: { section: string; visits: number }[];
  /** Where visits ended: the furthest section each one reached. */
  leftAt: { section: string; visits: number }[];
  clicks: { click: string; visits: number }[];
  devices: { device: string; visits: number }[];
  campaigns: { campaign: string; source: string; visits: number; signups: number }[];
}

export async function landingStats(days: number): Promise<LandingStats> {
  const sql = db();
  const since = sql`v.started_at > now() - make_interval(days => ${days})`;
  const signedUp = sql`exists (select 1 from coaches c where c.signup_visit_id = v.id)`;

  const [[totals], bySource, funnel, leftAt, clicks, devices, campaigns] = await Promise.all([
    sql<{ visits: number; signups: number; median: number | null; demo: number }[]>`
      select count(*)::int as visits,
             count(*) filter (where ${signedUp})::int as signups,
             percentile_cont(0.5) within group (order by seconds) as median,
             count(*) filter (where demo_used)::int as demo
      from landing_visits v where ${since}`,
    sql<{ source: string; medium: string; visits: number; start_clicks: number; signups: number; reached_end: number }[]>`
      select source, medium, count(*)::int as visits,
             count(*) filter (where clicks && array['start_free','google','email_signup'])::int as start_clicks,
             count(*) filter (where ${signedUp})::int as signups,
             count(*) filter (where 'end' = any(sections))::int as reached_end
      from landing_visits v where ${since}
      group by source, medium order by visits desc limit 30`,
    sql<{ section: string; visits: number }[]>`
      select s as section, count(*)::int as visits
      from landing_visits v, unnest(v.sections) as s where ${since} group by s`,
    sql<{ section: string; visits: number }[]>`
      select coalesce(nullif(last_section, ''), 'hero') as section, count(*)::int as visits
      from landing_visits v where ${since} group by 1`,
    sql<{ click: string; visits: number }[]>`
      select c as click, count(*)::int as visits from landing_visits v, unnest(v.clicks) as c where ${since} group by c order by visits desc`,
    sql<{ device: string; visits: number }[]>`
      select coalesce(nullif(device, ''), 'unknown') as device, count(*)::int as visits from landing_visits v where ${since} group by 1 order by visits desc`,
    sql<{ campaign: string; source: string; visits: number; signups: number }[]>`
      select campaign, source, count(*)::int as visits, count(*) filter (where ${signedUp})::int as signups
      from landing_visits v where ${since} and campaign <> '' group by campaign, source order by visits desc limit 30`,
  ]);

  const order = (rows: { section: string; visits: number }[]) =>
    SECTIONS.map((s) => ({ section: s, visits: rows.find((r) => r.section === s)?.visits ?? 0 }));

  return {
    days,
    visits: totals.visits,
    signups: totals.signups,
    medianSeconds: Math.round(totals.median ?? 0),
    demoUsed: totals.demo,
    bySource: bySource.map((r) => ({ source: r.source, medium: r.medium, visits: r.visits, startClicks: r.start_clicks, signups: r.signups, reachedEnd: r.reached_end })),
    funnel: order(funnel),
    leftAt: order(leftAt),
    clicks,
    devices,
    campaigns,
  };
}
