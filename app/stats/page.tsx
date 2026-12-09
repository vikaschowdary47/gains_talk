import Link from "next/link";
import { notFound } from "next/navigation";
import { ownerSignedIn } from "@/lib/store";
import { SHORT_LINKS, landingStats } from "@/lib/analytics";
import { Icon } from "@/components/Icon";
import { Sidebar } from "@/components/ui";

export const dynamic = "force-dynamic";

const SECTION_NAMES: Record<string, string> = {
  hero: "Top of the page",
  demo: "Live demo",
  compare: "Comparison table",
  faq: "Questions",
  close: "Sign-up box",
  end: "Bottom of the page",
};
const CLICK_NAMES: Record<string, string> = {
  start_free: "Start free",
  google: "Start free with Google",
  email_signup: "Use email instead",
  login: "Log in",
  contact: "Email me",
  see_how: "See how it works",
};
const SOURCE_NAMES: Record<string, string> = {
  "youtube shorts": "YouTube Shorts",
  "youtube long-form": "YouTube videos",
  "instagram bio": "Instagram bio",
  "tiktok bio": "TikTok bio",
  direct: "Typed in or unknown",
  youtube: "YouTube",
  instagram: "Instagram",
  tiktok: "TikTok",
};
const sourceName = (source: string, medium: string) => {
  const key = medium ? `${source} ${medium}` : source;
  if (SOURCE_NAMES[key]) return SOURCE_NAMES[key];
  const name = source.charAt(0).toUpperCase() + source.slice(1);
  return medium ? `${name} (${medium})` : name;
};
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const pct = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0);

function Bar({ label, value, of, note }: { label: string; value: number; of: number; note?: string }) {
  const p = pct(value, of);
  return (
    <div style={{ display: "grid", gap: 4 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 14 }}>
        <span style={{ fontWeight: 600 }}>{label}</span>
        <span className="muted">{value} ({p}%){note ? ` ${note}` : ""}</span>
      </div>
      <div style={{ height: 10, borderRadius: 6, background: "#ECEEF5", overflow: "hidden" }}>
        <div style={{ width: `${p}%`, height: "100%", background: "var(--grad)", borderRadius: 6 }} />
      </div>
    </div>
  );
}

/** The GainsTalk owner's view of gainstalk.com: where visitors come from and how far they get. */
export default async function StatsPage({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  if (!(await ownerSignedIn())) notFound();
  const { d } = await searchParams;
  const days = d === "7" ? 7 : d === "90" ? 90 : 30;
  const s = await landingStats(days);
  const base = (process.env.APP_URL || "https://gainstalk.com").replace(/\/$/, "").replace(/^https?:\/\/(www\.)?/, "");

  return (
    <main className="app plain has-nav narrow">
      <Sidebar />
      <div className="pad stack">
        <Link href="/team" className="back"><Icon name="chevron-left" size={24} stroke={2.2} /> Your team</Link>
        <div className="stack-sm" style={{ padding: "0 4px" }}>
          <h1 className="display" style={{ fontSize: 30, lineHeight: "34px", fontWeight: 800 }}>Website stats</h1>
          <p className="small muted" style={{ margin: 0 }}>Visits to gainstalk.com. Counted in your own database, with no cookies and nothing personal.</p>
        </div>

        <div className="row" style={{ gap: 8 }} role="group" aria-label="Time range">
          {[7, 30, 90].map((n) => (
            <Link key={n} href={`/stats?d=${n}`} className="btn btn-sm" aria-current={n === days ? "page" : undefined}
              style={{ background: n === days ? "var(--ink)" : "#fff", color: n === days ? "#fff" : "var(--ink)", border: "1px solid var(--line)" }}>
              Last {n} days
            </Link>
          ))}
        </div>

        <section className="card" style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0,1fr))", gap: 14 }} aria-label="Summary">
          {[
            ["Visits", s.visits],
            ["Sign-ups", s.signups],
            ["Tried the demo", `${pct(s.demoUsed, s.visits)}%`],
            ["Typical time on page", `${s.medianSeconds}s`],
          ].map(([k, v]) => (
            <div key={k as string}>
              <div className="small muted">{k}</div>
              <div className="display" style={{ fontSize: 28, fontWeight: 800 }}>{v}</div>
            </div>
          ))}
        </section>

        <section className="card" style={{ gap: 12 }} aria-labelledby="funnel-h">
          <h2 id="funnel-h" style={{ fontSize: 17, fontWeight: 800, margin: 0 }}>How far people get</h2>
          {s.funnel.map((f) => <Bar key={f.section} label={SECTION_NAMES[f.section]} value={f.visits} of={s.visits} />)}
        </section>

        <section className="card" style={{ gap: 12 }} aria-labelledby="left-h">
          <h2 id="left-h" style={{ fontSize: 17, fontWeight: 800, margin: 0 }}>Where they leave</h2>
          <p className="small muted" style={{ margin: 0 }}>The last part of the page each visitor saw.</p>
          {s.leftAt.filter((l) => l.visits > 0).sort((a, b) => b.visits - a.visits).map((l) => (
            <Bar key={l.section} label={SECTION_NAMES[l.section]} value={l.visits} of={s.visits} />
          ))}
          {s.visits === 0 && <p className="small muted" style={{ margin: 0 }}>No visits yet.</p>}
        </section>

        <section className="card" style={{ gap: 10 }} aria-labelledby="src-h">
          <h2 id="src-h" style={{ fontSize: 17, fontWeight: 800, margin: 0 }}>Where they come from</h2>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
              <thead>
                <tr style={{ textAlign: "left", color: "var(--muted)" }}>
                  <th style={{ padding: "6px 4px" }}>Source</th><th style={{ padding: "6px 4px" }}>Visits</th>
                  <th style={{ padding: "6px 4px" }}>Saw the end</th><th style={{ padding: "6px 4px" }}>Sign-ups</th>
                </tr>
              </thead>
              <tbody>
                {s.bySource.map((r) => (
                  <tr key={r.source + r.medium} style={{ borderTop: "1px solid var(--line)" }}>
                    <td style={{ padding: "8px 4px", fontWeight: 600 }}>{sourceName(r.source, r.medium)}</td>
                    <td style={{ padding: "8px 4px" }}>{r.visits}</td>
                    <td style={{ padding: "8px 4px" }}>{pct(r.reachedEnd, r.visits)}%</td>
                    <td style={{ padding: "8px 4px", fontWeight: 700 }}>{r.signups}</td>
                  </tr>
                ))}
                {s.bySource.length === 0 && <tr><td colSpan={4} className="muted" style={{ padding: "8px 4px" }}>No visits yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        {s.campaigns.length > 0 && (
          <section className="card" style={{ gap: 10 }} aria-labelledby="camp-h">
            <h2 id="camp-h" style={{ fontSize: 17, fontWeight: 800, margin: 0 }}>Videos and posts</h2>
            {s.campaigns.map((c) => (
              <div key={c.campaign + c.source} style={{ display: "flex", justifyContent: "space-between", fontSize: 14, borderTop: "1px solid var(--line)", paddingTop: 8 }}>
                <span><b>{c.campaign}</b> <span className="muted">({sourceName(c.source, "")})</span></span>
                <span>{plural(c.visits, "visit")}, {plural(c.signups, "sign-up")}</span>
              </div>
            ))}
          </section>
        )}

        {s.clicks.length > 0 && (
          <section className="card" style={{ gap: 12 }} aria-labelledby="clk-h">
            <h2 id="clk-h" style={{ fontSize: 17, fontWeight: 800, margin: 0 }}>Buttons pressed</h2>
            {s.clicks.map((c) => <Bar key={c.click} label={CLICK_NAMES[c.click] ?? c.click} value={c.visits} of={s.visits} />)}
          </section>
        )}

        <section className="card" style={{ gap: 10 }} aria-labelledby="links-h">
          <h2 id="links-h" style={{ fontSize: 17, fontWeight: 800, margin: 0 }}>Your tracking links</h2>
          <p className="small muted" style={{ margin: 0 }}>Use the right one in each place and the table above shows what works. Add <b>?c=video-name</b> to tell videos apart, e.g. {base}/yt?c=my-first-video.</p>
          {Object.entries(SHORT_LINKS).map(([code, l]) => (
            <div key={code} style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 14, borderTop: "1px solid var(--line)", paddingTop: 8 }}>
              <b style={{ fontFamily: "var(--mono, monospace)" }}>{base}/{code}</b>
              <span className="muted" style={{ textAlign: "right" }}>{l.label}</span>
            </div>
          ))}
        </section>
      </div>
    </main>
  );
}
