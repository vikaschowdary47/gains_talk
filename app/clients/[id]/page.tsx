import LiveRefresh from "@/components/LiveRefresh";
import Link from "next/link";
import { notFound } from "next/navigation";
import { canEdit, readDB } from "@/lib/store";
import { teamMembers } from "@/lib/accounts";
import { COUNTRIES, countryOf, flag, phoneOf } from "@/lib/countries";
import ClientSetup from "./ClientSetup";
import { timeLabel, firstName } from "@/lib/util";
import { CHANNELS } from "@/lib/channels";
import { Icon, Rings } from "@/components/Icon";
import { Avatar, ChannelChip, Sidebar } from "@/components/ui";
import RemoveClient from "./RemoveClient";
import CatchUp from "./CatchUp";
import CheckinLink from "./CheckinLink";
import ChatComposer from "./ChatComposer";
import DeleteMessage from "./DeleteMessage";
import { replyChannel, windowClosesAt } from "@/lib/outgoing";
import { igIdsOf } from "@/lib/ig-history";
import { currentBrief } from "@/lib/brief";
import { statSummary } from "@/lib/stats";
import type { Stat } from "@/lib/types";

const num = (n: number) => (Math.abs(n) >= 1000 ? Math.round(n).toLocaleString("en-US") : String(Math.round(n * 10) / 10));
const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/** A clean line chart for one stat: start and end values, first and last dates. */
function StatChart({ points, unit, label }: { points: Stat[]; unit: string; label: string }) {
  if (points.length < 2) return null;
  const W = 320, H = 110, L = 8, R = 8, T = 14, B = 14;
  const vals = points.map((p) => p.value);
  const times = points.map((p) => Date.parse(p.at));
  const min = Math.min(...vals), max = Math.max(...vals);
  // Keep a sensible scale so tiny changes look small (e.g. 0.4 lb on a weight chart).
  const floor = Math.abs(max) * (unit === "lb" || unit === "kg" ? 0.02 : 0.15);
  const span = Math.max(max - min, floor, 1);
  const mid = (max + min) / 2;
  const lo = mid - span / 2;
  const t0 = times[0], tspan = times[times.length - 1] - t0 || 1;
  const xy = points.map((p, i) => [L + ((times[i] - t0) / tspan) * (W - L - R), T + (1 - (p.value - lo) / span) * (H - T - B)]);
  const d = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const last = xy[xy.length - 1];
  return (
    <figure style={{ margin: 0, display: "flex", flexDirection: "column", gap: 4 }}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto" }} role="img" aria-label={`${label} from ${points[0].value} ${unit} on ${shortDate(points[0].at)} to ${points[points.length - 1].value} ${unit} on ${shortDate(points[points.length - 1].at)}`}>
        <line x1={L} x2={W - R} y1={T} y2={T} stroke="#E7E8F1" strokeWidth="1" />
        <line x1={L} x2={W - R} y1={H - B} y2={H - B} stroke="#E7E8F1" strokeWidth="1" />
        <path d={d} fill="none" stroke="var(--primary)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        {xy.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i === xy.length - 1 ? 4.5 : 3} fill={i === xy.length - 1 ? "var(--primary)" : "#fff"} stroke="var(--primary)" strokeWidth="2" />)}
        <circle cx={last[0]} cy={last[1]} r="9" fill="var(--primary)" opacity="0.12" />
      </svg>
      <figcaption className="row small muted" style={{ justifyContent: "space-between" }}>
        <span>{shortDate(points[0].at)}: {num(points[0].value)} {unit}</span>
        <span>{shortDate(points[points.length - 1].at)}: {num(points[points.length - 1].value)} {unit}</span>
      </figcaption>
    </figure>
  );
}

export const dynamic = "force-dynamic";

export default async function ClientPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const db = await readDB();
  const c = db.contacts.find((x) => x.id === id && x.isClient);
  if (!c) notFound();

  // Team: who handles this client, and whether the person looking may act on them.
  const editable = canEdit(db, c.id);
  const isAdmin = db.access?.role !== "coach";
  const members = db.teamId ? await teamMembers(db.teamId) : [];
  const coach = members.find((m) => m.id === c.coachId);
  const country = countryOf(c);

  type Tab = "summary" | "chat" | "progress" | "notes";
  const tab: Tab = (["summary", "chat", "progress", "notes"] as const).find((t) => t === sp.tab) ?? "summary";

  const msgs = db.messages.filter((m) => m.clientId === c.id).sort((a, b) => b.at.localeCompare(a.at));
  const waiting = msgs.find((m) => m.status === "needs_reply");
  const lastIn = msgs.find((m) => m.direction === "in");
  const promises = db.promises.filter((p) => p.clientId === c.id).sort((a, b) => Number(a.done) - Number(b.done));
  const openPromises = promises.filter((p) => !p.done);
  const channels = [...new Set([...c.handles.map((h) => h.channel), ...msgs.map((m) => m.channel)])].filter((ch) => ch !== "checkin");
  const stats = statSummary(c.stats);
  // The latest 30, plus 100 more each time the coach taps "Show older messages".
  const shown = Math.max(30, Math.min(Number(sp.show) || 30, 20000));
  const thread = msgs.slice(0, shown).reverse(); // oldest first, like a chat
  const tz = db.settings.timeZone || "America/Chicago";
  const dayKey = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: tz });
  const dayLabel = (iso: string) => {
    const d = new Date(iso);
    if (dayKey(d) === dayKey(new Date())) return "Today";
    if (dayKey(d) === dayKey(new Date(Date.now() - 86_400_000))) return "Yesterday";
    return d.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: tz });
  };
  const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: tz });
  const first = firstName(c.name);
  const hasInstagram = igIdsOf(c.handles).length > 0;
  const brief = currentBrief(db, c);
  const badge = { "check-in": ["Needs a check-in", "#FFF3D6", "#5A3E00"], "on-track": ["On track", "#DDF4E8", "#15603C"], steady: ["Steady", "#E7E8F1", "#2E3352"], new: ["Getting started", "#E7E8F1", "#2E3352"] }[brief.status];
  const tone = { warn: "#A8410F", good: "#15603C", info: "var(--muted)" } as const;
  const lastCheckin = msgs.find((m) => m.channel === "checkin");
  // The Chat tab's message box: which app it sends on and whether that app's 24-hour window is open.
  const sendOn = (() => { const ch = replyChannel(db, c.id); return ch === "checkin" ? "portal" : ch; })();
  const closes = windowClosesAt(db, c.id, sendOn);
  const sendWindow: "open" | "closed" | "none" = closes === "none" ? "none" : closes ? "open" : "closed";
  const closesLabel = typeof closes === "string" && closes !== "none"
    ? `${dayLabel(closes) === "Today" ? "today" : new Date(closes).toLocaleDateString("en-US", { weekday: "long", timeZone: tz })} at ${clock(closes)}`
    : undefined;
  const messageHref = !editable ? null : waiting ? `/reply/${waiting.id}` : lastIn ? `/reply/${lastIn.id}?mode=nudge` : null;
  // The three numbers that matter most: problems first.
  const keySignals = [...brief.signals].sort((a, b) => (a.level === "warn" ? 0 : 1) - (b.level === "warn" ? 0 : 1)).slice(0, 3);
  const tabs: [Tab, string][] = [["summary", "Summary"], ["chat", "Chat"], ["progress", "Progress"], ["notes", "Notes"]];

  return (
    <main className="app has-nav" style={{ paddingBottom: 48 }}>
      <LiveRefresh />
      <Sidebar />
      <header className="chero">
        <Rings color="#7BE0B8" />
        <div className="row" style={{ justifyContent: "space-between" }}>
          <Link href="/clients" className="back-light"><Icon name="chevron-left" size={24} stroke={2.2} /> Clients</Link>
          {messageHref && (
            <Link href={messageHref} className="btn btn-pill btn-peri" style={{ height: 40 }}>
              <Icon name="chat" size={16} stroke={2.4} /> {waiting ? "Reply" : "Check in"}
            </Link>
          )}
        </div>
        <div className="row" style={{ gap: 12 }}>
          <Avatar initials={c.initials} color={c.avatar} size={52} />
          <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
            <h1 className="display" style={{ fontSize: 24, lineHeight: "28px", fontWeight: 800 }}>{c.name}</h1>
            <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
              <span style={{ fontSize: 12, fontWeight: 700, padding: "3px 9px", borderRadius: 999, background: badge[1], color: badge[2] }}>{badge[0]}</span>
              {channels.map((ch) => <ChannelChip key={ch} channel={ch} />)}
            </div>
            {(coach || country) && (
              <span style={{ fontSize: 13, fontWeight: 600, color: "rgba(255,255,255,0.78)" }}>
                {[country && `${flag(country)} ${COUNTRIES[country] ?? country}`, coach && `Coach: ${coach.name}`].filter(Boolean).join(" · ")}
              </span>
            )}
          </div>
        </div>
      </header>

      <div className="client-body">
        <nav className="ctabs" aria-label={`${first}'s sections`}>
          {tabs.map(([k, label]) => (
            <Link key={k} href={k === "summary" ? `/clients/${c.id}` : `/clients/${c.id}?tab=${k}`} aria-current={tab === k ? "page" : undefined} scroll={false}>{label}</Link>
          ))}
        </nav>

        {!editable && (
          <p className="small" role="status" style={{ margin: "12px 16px 0", padding: "10px 12px", borderRadius: 12, background: "var(--amber-tint)", color: "var(--amber-ink)", fontWeight: 600 }}>
            {coach ? `${coach.name}'s client` : "Not your client"}. You can look, but only {coach ? coach.name : "their coach"} can reply.
          </p>
        )}

        {tab === "summary" && (
          <>
            <section className="pad" aria-label="Summary">
              <div className="card" style={{ gap: 14, borderRadius: 20 }}>
                <p style={{ margin: 0, fontSize: 17, lineHeight: "25px" }}>{brief.text}</p>
                {keySignals.length > 0 && (
                  <div style={{ display: "grid", gridTemplateColumns: `repeat(${keySignals.length}, minmax(0, 1fr))`, gap: 8 }}>
                    {keySignals.map((sg) => (
                      <div key={sg.key} style={{ background: "var(--bg, #F4F4F8)", borderRadius: 14, padding: "10px", display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
                        <span className="small muted" style={{ fontSize: 12 }}>{sg.label}</span>
                        <span style={{ fontSize: 18, fontWeight: 800 }}>{sg.value}</span>
                        <span style={{ fontSize: 12, lineHeight: "15px", fontWeight: 600, color: tone[sg.level] }}>{sg.detail}</span>
                      </div>
                    ))}
                  </div>
                )}
                {messageHref && (
                  <Link href={messageHref} className="btn btn-primary">
                    <Icon name="chat" size={18} stroke={2.2} /> {waiting ? `Reply to ${first}` : `Check in with ${first}`}
                  </Link>
                )}
              </div>
            </section>

            {editable && (
              <section className="pad" aria-label="Weekly check-in">
                <CheckinLink id={c.id} first={first} last={lastCheckin ? timeLabel(lastCheckin.at).toLowerCase() : undefined} />
              </section>
            )}

            {(isAdmin || editable) && (
              <section className="pad" aria-label="Coach and contact details">
                <ClientSetup
                  id={c.id}
                  coaches={isAdmin && members.some((m) => m.teamRole === "coach") ? members.filter((m) => m.teamRole === "coach").map((m) => ({ id: m.id, name: m.name })) : undefined}
                  coachId={c.coachId}
                  canEditCountry={editable}
                  country={country}
                  countryGuessed={!!country && !c.country}
                  countries={Object.entries(COUNTRIES).sort((a, b) => a[1].localeCompare(b[1]))}
                  email={c.email}
                  phone={phoneOf(c).phone}
                  phoneGuessed={phoneOf(c).guessed}
                />
              </section>
            )}

            {lastIn && (
              <section className="pad stack-sm" aria-labelledby="latest">
                <h2 id="latest" className="h2" style={{ fontSize: 18, margin: "0 4px" }}>Latest from {first}</h2>
                <Link href={`/clients/${c.id}?tab=chat`} scroll={false} className="card" style={{ gap: 6, borderRadius: 20, color: "var(--ink)", textDecoration: "none" }}>
                  <p className="bubble in grey" style={{ margin: 0 }}>{lastIn.text}</p>
                  <span className="small muted">{timeLabel(lastIn.at)} · See the whole chat</span>
                </Link>
              </section>
            )}

            {openPromises.length > 0 && (
              <section className="pad stack-sm" aria-labelledby="owed">
                <h2 id="owed" className="h2" style={{ fontSize: 18, margin: "0 4px" }}>You promised</h2>
                {openPromises.map((p) => (
                  <div key={p.id} className="list-item" style={{ background: "var(--amber-tint)" }}>
                    <span className="avatar" style={{ width: 36, height: 36, borderRadius: 12, background: "var(--amber)" }}><Icon name="clock" size={18} stroke={2.2} /></span>
                    <span className="grow" style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                      <span style={{ fontSize: 15, fontWeight: 700 }}>{p.text}</span>
                      {p.due && <span style={{ fontSize: 13, fontWeight: 600, color: "var(--amber-ink)" }}>Due {p.due}</span>}
                    </span>
                  </div>
                ))}
              </section>
            )}
          </>
        )}

        {tab === "chat" && (
          <section className="pad" aria-label="Conversation">
            {thread.length === 0 ? (
              <p className="small muted" style={{ margin: "0 4px" }}>
                {sendOn === "instagram" || sendOn === "messenger"
                  ? `No messages yet. ${CHANNELS[sendOn].label} only lets apps reply after ${first} messages you, so their first DM shows up here. You can message them on their GainsTalk page any time.`
                  : "No messages yet."}
              </p>
            ) : (
              <div className="card" style={{ gap: 6, borderRadius: 20, padding: "14px 12px" }}>
                {msgs.length > thread.length && (
                  <div className="center" style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, margin: "0 0 4px" }}>
                    <Link href={`/clients/${c.id}?tab=chat&show=${shown + 100}`} scroll={false} className="btn btn-pill sm">Show older messages</Link>
                    <p className="small muted" style={{ margin: 0 }}>Showing the last {thread.length} of {msgs.length} messages</p>
                  </div>
                )}
                {thread.map((m, i) => {
                  const day = dayLabel(m.at);
                  const showDay = i === 0 || dayLabel(thread[i - 1].at) !== day;
                  const mine = m.direction === "out";
                  return (
                    <div key={m.id} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      {showDay && <p className="small muted center" style={{ margin: "10px 0 4px", fontWeight: 600 }}>{day}</p>}
                      <div style={{ display: "flex", justifyContent: mine ? "flex-end" : "flex-start" }}>
                        <div style={{ maxWidth: "82%", display: "flex", flexDirection: "column", alignItems: mine ? "flex-end" : "flex-start", gap: 3 }}>
                          {!(m.text === "[Photo]" && m.photos?.length) && <div style={{ background: mine ? "var(--grad)" : "#EEEFF5", color: "var(--ink)", padding: "9px 13px", borderRadius: 18, borderBottomRightRadius: mine ? 6 : 18, borderBottomLeftRadius: mine ? 18 : 6, fontSize: 15, lineHeight: "21px", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                            {m.audioUrl ? <audio controls src={m.audioUrl} style={{ width: 220 }} /> : m.text}
                          </div>}
                          {m.photos && m.photos.length > 0 && (
                            <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                              {m.photos.map((ph) => (
                                <a key={ph} href={`/api/files/${ph}`} target="_blank" rel="noreferrer">
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img src={`/api/files/${ph}`} alt={mine ? `Photo you sent ${first}` : `Photo from ${first}`} style={m.channel === "checkin" ? { width: 92, height: 120, objectFit: "cover", borderRadius: 12 } : { maxWidth: 240, width: "100%", maxHeight: 320, objectFit: "cover", borderRadius: 12 }} />
                                </a>
                              ))}
                            </div>
                          )}
                          <span className="small muted" style={{ fontSize: 12 }}>
                            {mine ? "You" : first}, {clock(m.at)}{m.channel !== "instagram" || c.handles.some((h) => h.channel !== "instagram") ? ` on ${CHANNELS[m.channel].label}` : ""}
                            {editable && <DeleteMessage id={m.id} />}
                          </span>
                          {mine && m.sentVia === "api" && m.sendError && <span className="send-note bad">{m.sendError}</span>}
                          {mine && m.sentVia === "manual" && <span className="send-note bad">{m.sendError ?? `Copied for you to send in ${CHANNELS[m.channel].label}. GainsTalk didn't send this one.`}</span>}
                          {mine && m.sentVia === "demo" && <span className="send-note">Demo client, so nothing was sent.</span>}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {editable && (
              <ChatComposer
                clientId={c.id}
                first={first}
                app={CHANNELS[sendOn]?.label ?? sendOn}
                window={sendWindow}
                closesLabel={closesLabel}
                hasPage={Boolean(c.checkinToken)}
                onPage={sendOn === "portal"}
              />
            )}
          </section>
        )}

        {tab === "progress" && (
          <>
            {c.goals.length > 0 && (
              <section className="pad stack-sm" aria-labelledby="goals">
                <h2 id="goals" className="h2" style={{ fontSize: 18, margin: "0 4px" }}>Goal</h2>
                {c.goals.map((g) => (
                  <div key={g.id} className="card" style={{ gap: 10, borderRadius: 20 }}>
                    <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
                      <span style={{ fontSize: 16, fontWeight: 700 }}>{g.title}</span>
                      {g.target && <span style={{ fontSize: 14, fontWeight: 600, color: "var(--mint-ink)", flex: "none" }}>{g.target}</span>}
                    </div>
                    {typeof g.progress === "number" && (
                      <div className="progress" role="progressbar" aria-label={`${g.title} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(g.progress * 100)}>
                        <span style={{ width: `${Math.round(g.progress * 100)}%` }} />
                      </div>
                    )}
                    {g.progressLabel && <span className="small muted">{g.progressLabel}</span>}
                  </div>
                ))}
              </section>
            )}
            <section className="pad stack-sm" aria-label="Numbers">
              {stats.length === 0 ? (
                <p className="small muted" style={{ margin: "0 4px" }}>When {first} mentions a number like their weight, steps or sleep, it shows up here with a chart.</p>
              ) : (
                stats.map((st) => (
                  <div key={st.kind} className="card" style={{ gap: 8, borderRadius: 20, padding: 16 }}>
                    <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
                      <span style={{ fontSize: 15, fontWeight: 700 }}>{st.label}</span>
                      <span className="small muted">{timeLabel(st.latest.at)}</span>
                    </div>
                    <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
                      <span className="display" style={{ fontSize: 28, fontWeight: 800, lineHeight: "32px" }}>
                        {num(st.latest.value)}<span style={{ fontSize: 15, fontWeight: 600, marginLeft: 4 }}>{st.latest.unit}</span>
                      </span>
                      {st.change !== null && st.change !== 0 ? (
                        <span style={{ fontSize: 14, fontWeight: 600 }}>{st.change > 0 ? "Up" : "Down"} {num(Math.abs(st.change))} {st.latest.unit} since {shortDate(st.points[0].at)}</span>
                      ) : (
                        <span className="small muted">{st.points.length > 1 ? "No change yet" : "Logged once. The chart starts with the next one."}</span>
                      )}
                    </div>
                    <StatChart points={st.points} unit={st.latest.unit} label={st.label} />
                  </div>
                ))
              )}
            </section>
          </>
        )}

        {tab === "notes" && (
          <>
            <section className="pad stack-sm" aria-labelledby="about">
              <h2 id="about" className="h2" style={{ fontSize: 18, margin: "0 4px" }}>About {first}</h2>
              <div className="card" style={{ gap: 12, borderRadius: 20 }}>
                {c.about?.summary || c.about?.facts.length ? (
                  <>
                    {c.about.summary && <p style={{ margin: 0, fontSize: 16, lineHeight: "24px" }}>{c.about.summary}</p>}
                    {c.about.facts.length > 0 && (
                      <ul style={{ margin: 0, paddingLeft: 20, display: "flex", flexDirection: "column", gap: 6, fontSize: 15, lineHeight: "21px" }}>
                        {c.about.facts.map((f) => <li key={f}>{f}</li>)}
                      </ul>
                    )}
                    <span className="small muted">Written from your chats, {timeLabel(c.about.updatedAt).toLowerCase()}.</span>
                  </>
                ) : (
                  <p style={{ margin: 0, fontSize: 15, lineHeight: "22px", color: "var(--muted)" }}>
                    {c.about ? `Not enough to go on yet. Notes appear once ${first} talks about goals, training, food or their week.` : `Nothing here yet. GainsTalk can read ${first}'s messages and note their goals, injuries, schedule and preferences.`}
                  </p>
                )}
                {editable && <CatchUp id={c.id} hasInstagram={hasInstagram} />}
              </div>
            </section>
            {promises.length > 0 && (
              <section className="pad stack-sm" aria-labelledby="promises">
                <h2 id="promises" className="h2" style={{ fontSize: 18, margin: "0 4px" }}>Your promises</h2>
                {promises.map((p) => (
                  <div key={p.id} className="list-item" style={{ background: p.done ? "#fff" : "var(--amber-tint)" }}>
                    <span className="grow" style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                      <span style={{ fontSize: 15, fontWeight: p.done ? 600 : 700, color: p.done ? "var(--muted)" : "var(--ink)", textDecoration: p.done ? "line-through" : "none" }}>{p.text}</span>
                      <span style={{ fontSize: 13, fontWeight: 600, color: p.done ? "var(--muted)" : "var(--amber-ink)" }}>{p.done ? "Done" : p.due ? `Due ${p.due}` : "Open"}</span>
                    </span>
                  </div>
                ))}
              </section>
            )}
            {isAdmin && (
              <section className="pad" aria-label="Remove client">
                <RemoveClient id={c.id} name={c.name} />
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}
