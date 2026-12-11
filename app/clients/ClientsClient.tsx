"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ClientRow, ClientStatus } from "@/lib/queries";
import { Icon } from "@/components/Icon";
import { Avatar, ChannelChip, TabBar, postJSON } from "@/components/ui";
import type { Channel } from "@/lib/types";

interface Hidden { id: string; name: string; initials: string; avatar: string; channel: Channel }

const STATUS: Record<ClientStatus, { bg: string; ink: string }> = {
  replies: { bg: "var(--peri)", ink: "var(--ink)" },
  quiet: { bg: "var(--coral)", ink: "var(--ink)" },
  track: { bg: "var(--mint-tint)", ink: "var(--mint-ink)" },
};

type Filter = "all" | ClientStatus;

type Row = ClientRow & { coachId: string; coachName?: string; country?: string };

interface Props {
  rows: Row[];
  hidden: Hidden[];
  owner?: boolean;
  /** Team admin: can add clients and sees everyone. Coaches see their clients. */
  admin: boolean;
  me: string;
  coaches: { id: string; name: string }[];
  countries: { code: string; label: string }[];
}

export default function ClientsClient({ rows, hidden, owner, admin, me, coaches, countries }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [showHidden, setShowHidden] = useState(false);
  const demo = async (method: "POST" | "DELETE") => {
    setBusy("demo");
    const res = await fetch("/api/demo/client", { method }).then((r) => r.json()).catch(() => null);
    setBusy(null);
    if (method === "POST" && res?.id) router.push(`/clients/${res.id}`);
    else router.refresh();
  };
  const makeClient = async (id: string) => {
    setBusy(id);
    await postJSON("/api/settings", { clients: { [id]: true } });
    setBusy(null);
    router.refresh();
  };
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  // Coach filter: "" everyone, "none" not assigned, "mine" for a coach, or a coach id.
  const [coachFilter, setCoachFilter] = useState(admin ? "" : "mine");
  const [countryFilter, setCountryFilter] = useState("");
  const coachOk = (r: Row) =>
    coachFilter === "" ||
    (coachFilter === "none" && !r.coachId) ||
    (coachFilter === "mine" && r.coachId === me) ||
    r.coachId === coachFilter;
  const count = (s: ClientStatus) => rows.filter((r) => r.status === s).length;
  const filters: { key: Filter; label: string; fill: string; ink: string; dot: string }[] = [
    { key: "all", label: `All ${rows.length}`, fill: "var(--navy)", ink: "#fff", dot: "var(--peri)" },
    { key: "replies", label: `Replies ${count("replies")}`, fill: "var(--peri)", ink: "var(--ink)", dot: "var(--primary)" },
    { key: "quiet", label: `Quiet ${count("quiet")}`, fill: "var(--coral)", ink: "var(--ink)", dot: "#D9481F" },
    { key: "track", label: `On track ${count("track")}`, fill: "var(--mint)", ink: "var(--ink)", dot: "var(--mint-ink)" },
  ];
  const shown = rows.filter(
    (r) =>
      (filter === "all" || r.status === filter) &&
      coachOk(r) &&
      (!countryFilter || r.country === countryFilter) &&
      r.name.toLowerCase().includes(q.trim().toLowerCase()),
  );
  const someoneElses = !admin && rows.some((r) => r.coachId !== me);

  return (
    <main className="app plain has-nav">
      <div className="pad stack">
        <header className="row" style={{ justifyContent: "space-between", padding: "0 4px" }}>
          <h1 className="h1" style={{ fontSize: 36, lineHeight: "40px" }}>Clients</h1>
          {admin && (
            <Link href="/onboarding/clients?from=clients" className="btn btn-primary btn-round" aria-label="Choose who counts as a client">
              <Icon name="plus" size={22} stroke={2.4} />
            </Link>
          )}
        </header>

        {admin && (
          <div className="row" style={{ gap: 8, flexWrap: "wrap", padding: "0 4px", alignItems: "center" }}>
            <span className="small muted" style={{ fontWeight: 600 }}>Add clients:</span>
            <Link href="/import/instagram" className="btn btn-pill sm btn-white">From Instagram</Link>
            <Link href="/import/whatsapp" className="btn btn-pill sm btn-white">From WhatsApp</Link>
            <Link href="/import/sheet" className="btn btn-pill sm btn-white">From a spreadsheet</Link>
            <Link href="/checkin-form" className="btn btn-pill sm btn-white" style={{ marginLeft: "auto" }}>
              <Icon name="note" size={15} stroke={2.2} /> Weekly check-in form
            </Link>
          </div>
        )}

        {((admin && coaches.length > 0) || someoneElses || countries.length > 1) && (
          <div className="row" style={{ gap: 8, padding: "0 4px" }}>
            {admin && coaches.length > 0 && (
              <select className="input" aria-label="Filter by coach" value={coachFilter} onChange={(e) => setCoachFilter(e.target.value)} style={{ flex: 1, minWidth: 0, height: 44 }}>
                <option value="">All coaches</option>
                <option value="none">Not assigned</option>
                {coaches.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            )}
            {someoneElses && (
              <select className="input" aria-label="Whose clients" value={coachFilter} onChange={(e) => setCoachFilter(e.target.value)} style={{ flex: 1, minWidth: 0, height: 44 }}>
                <option value="mine">My clients</option>
                <option value="">Everyone&apos;s</option>
              </select>
            )}
            {countries.length > 1 && (
              <select className="input" aria-label="Filter by country" value={countryFilter} onChange={(e) => setCountryFilter(e.target.value)} style={{ flex: 1, minWidth: 0, height: 44 }}>
                <option value="">All countries</option>
                {countries.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
              </select>
            )}
          </div>
        )}

        <label className="search">
          <Icon name="search" size={18} stroke={2.2} />
          <span className="sr-only">Search clients</span>
          <input type="search" placeholder="Search clients" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>

        <div className="filters" role="group" aria-label="Filter clients">
          {filters.map((f) => {
            const on = filter === f.key;
            return (
              <button key={f.key} type="button" aria-pressed={on} onClick={() => setFilter(f.key)} style={{ background: on ? f.fill : "#fff", color: on ? f.ink : "var(--ink)" }}>
                <span className="dot" style={{ background: on ? (f.key === "all" ? "var(--peri)" : "var(--ink)") : f.dot }} />
                {f.label}
              </button>
            );
          })}
        </div>

        {rows.length === 0 ? (
          <p className="lead center" style={{ marginTop: 24 }}>No clients yet. Add them from Instagram or WhatsApp above, or try a demo client to see how it works.</p>
        ) : shown.length === 0 ? (
          <p className="lead center" style={{ marginTop: 24 }}>No clients match that.</p>
        ) : (
          <ul className="list cards">
            {shown.map((r) => (
              <li key={r.id}>
                <Link href={`/clients/${r.id}`} className="list-item" style={r.status === "replies" ? { boxShadow: "inset 4px 0 0 #3A6FF2" } : undefined}>
                  <Avatar initials={r.initials} color={r.avatar} size={46} />
                  <span className="grow" style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                    <span className="row" style={{ justifyContent: "space-between", gap: 8 }}>
                      <span style={{ fontSize: 16, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.name}</span>
                      <span className="small muted" style={{ flex: "none" }}>{r.when}</span>
                    </span>
                    {r.preview && (
                      <span className="small" style={{ color: r.status === "replies" ? "var(--ink)" : "var(--muted)", fontWeight: r.status === "replies" ? 700 : 400, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {r.preview.mine ? "You: " : ""}{r.preview.text}
                      </span>
                    )}
                    <span className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                      <span className="pill" style={{ height: 24, background: STATUS[r.status].bg, color: STATUS[r.status].ink }}>{r.statusLabel}</span>
                      <ChannelChip channel={r.channelKey} />
                      {r.country && <span className="small" style={{ fontWeight: 600 }} title={r.country}>{String.fromCodePoint(...[...r.country].map((ch) => 127397 + ch.charCodeAt(0)))}</span>}
                      {admin && coaches.length > 0 && (
                        <span className="small muted" style={{ fontWeight: 600 }}>{r.coachName ?? "Not assigned"}</span>
                      )}
                      {!admin && r.coachId !== me && <span className="small muted" style={{ fontWeight: 600 }}>{r.coachName ?? "Admin"} · view only</span>}
                    </span>
                  </span>
                  <span style={{ color: "#9A9CB0" }}><Icon name="chevron-right" size={16} stroke={2.4} /></span>
                </Link>
              </li>
            ))}
          </ul>
        )}


        {admin && (
        <div className="row" style={{ gap: 16, flexWrap: "wrap", justifyContent: "center", padding: "8px 4px" }}>
          {rows.some((r) => r.demo) ? (
            <button type="button" className="link-btn" disabled={busy === "demo"} onClick={() => demo("DELETE")} style={{ background: "none", border: 0, color: "var(--primary)", fontWeight: 600, fontSize: 15, cursor: "pointer", minHeight: 44 }}>{busy === "demo" ? "Removing…" : "Remove demo client"}</button>
          ) : (
            <button type="button" className="link-btn" disabled={busy === "demo"} onClick={() => demo("POST")} style={{ background: "none", border: 0, color: "var(--primary)", fontWeight: 600, fontSize: 15, cursor: "pointer", minHeight: 44 }}>{busy === "demo" ? "Adding…" : "Try a demo client"}</button>
          )}
          {owner && <Link href="/leads" style={{ fontWeight: 600, fontSize: 15, display: "inline-flex", alignItems: "center", minHeight: 44 }}>Coach sign-ups</Link>}
        </div>
        )}

        {hidden.length > 0 && (
          <section className="stack" style={{ gap: 8, marginTop: 8 }} aria-labelledby="hidden-h">
            <button type="button" className="btn btn-pill sm" style={{ alignSelf: "flex-start" }} aria-expanded={showHidden} onClick={() => setShowHidden((v) => !v)}>
              <span id="hidden-h">{showHidden ? "Hide" : "Show"} people you marked not a client ({hidden.length})</span>
            </button>
            {showHidden && (
              <>
                <p className="small muted" style={{ margin: "0 4px" }}>Their messages are dropped without being read. Add one as a client to start reading and drafting replies.</p>
                <ul className="list cards">
                  {hidden.map((h) => (
                    <li key={h.id} className="list-item">
                      <Avatar initials={h.initials} color="#E7E8EE" size={40} />
                      <span className="grow" style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
                        <span style={{ fontSize: 15, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{h.name}</span>
                        <ChannelChip channel={h.channel} />
                      </span>
                      <button type="button" className="btn btn-pill sm btn-primary" disabled={busy === h.id} onClick={() => makeClient(h.id)}>
                        {busy === h.id ? "Adding…" : "Add as client"}
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        )}
      </div>
      <TabBar />
    </main>
  );
}
