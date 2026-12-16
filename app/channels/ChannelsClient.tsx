"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Channel } from "@/lib/types";
import { Icon } from "@/components/Icon";
import { ChannelIcon, TabBar, Toast, postJSON, useToast } from "@/components/ui";
import WhatsAppConnect, { type WaSignup } from "./WhatsAppConnect";

export interface ChannelRow {
  channel: Channel;
  name: string;
  state: "on" | "partial" | "setup" | "soon" | "manual";
  note: string;
  /** A sign-in button for this channel (Instagram Login). */
  connect?: { href: string; label: string };
  /** Show a Disconnect button for this connected channel. */
  disconnect?: "instagram" | "whatsapp";
  /** WhatsApp Business app numbers: past chats can still be brought in (once, first 24 hours). */
  history?: { clients: number };
  /** Latest webhook call from Meta; null = expected but nothing yet. */
  lastHook?: { at: string; when: string; ok: boolean; result: string } | null;
  /** Setup notes for whoever runs GainsTalk; folded away from coaches. */
  tech?: string;
}

const BADGE: Record<ChannelRow["state"], { label: string; bg: string; ink: string }> = {
  on: { label: "On", bg: "var(--mint)", ink: "var(--ink)" },
  partial: { label: "Almost", bg: "var(--amber)", ink: "var(--ink)" },
  setup: { label: "Set up", bg: "var(--peri-tint)", ink: "var(--peri-ink)" },
  soon: { label: "Soon", bg: "#ECECF1", ink: "var(--muted)" },
  manual: { label: "Share in", bg: "var(--amber-tint)", ink: "var(--amber-ink)" },
};

export default function ChannelsClient(p: { rows: ChannelRow[]; clientCount: number; ignoredCount: number; forwarding: string; emailReady: boolean; ai: boolean; filesReady: boolean; notice?: string; owner?: boolean; waSignup?: WaSignup }) {
  const router = useRouter();
  const [toast, showToast] = useToast();
  useEffect(() => {
    if (!p.notice) return;
    showToast(p.notice);
    router.replace("/channels", { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.notice]);
  const disconnect = async (what: "instagram" | "whatsapp") => {
    const name = what === "instagram" ? "Instagram" : "WhatsApp";
    if (!window.confirm(`Disconnect ${name}? ${what === "instagram" ? "DMs stop" : "Messages stop"} coming in until you connect again. Messages already here stay.`)) return;
    await postJSON(`/api/${what}/disconnect`, {});
    showToast(`${name} disconnected`);
    router.refresh();
  };
  const [historyBusy, setHistoryBusy] = useState(false);
  const askHistory = async () => {
    setHistoryBusy(true);
    const res = await postJSON("/api/whatsapp/history", {});
    setHistoryBusy(false);
    showToast(res.error ?? "Asked WhatsApp for past chats. Keep the WhatsApp Business app open on your phone for a few minutes.");
    router.refresh();
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(p.forwarding);
      showToast("Address copied");
    } catch {
      showToast(p.forwarding);
    }
  };

  type Check = { label: string; ok: boolean; detail: string };
  const [waCheck, setWaCheck] = useState<{ channel: string; checks: Check[]; canFix: boolean } | null>(null);
  const [checking, setChecking] = useState(false);
  const checkWhatsApp = async (fix = false, channel = "whatsapp") => {
    setChecking(true);
    const res = await postJSON<{ checks: Check[]; canFix: boolean }>(`/api/${channel}/check`, { fix });
    setChecking(false);
    setWaCheck(res.error ? { channel, checks: [{ label: "Check", ok: false, detail: res.error }], canFix: false } : { channel, ...res });
  };


  const reset = async () => {
    if (!window.confirm("Start over with the demo data? This clears everything you've added.")) return;
    await postJSON("/api/reset", {});
    router.push("/welcome");
  };

  return (
    <main className="app plain has-nav">
      <Toast msg={toast} />
      <div className="pad stack">
        <header className="stack-sm" style={{ padding: "0 4px" }}>
          <h1 className="h1" style={{ fontSize: 36, lineHeight: "40px" }}>Channels</h1>
          <p className="lead">Connect where your clients message you. Nothing is sent until you approve it.</p>
        </header>

        <Link href="/onboarding/clients?from=channels" className="list-item" style={{ background: "var(--mint)" }}>
          <span className="avatar" style={{ width: 44, height: 44, borderRadius: 14, background: "var(--navy)", color: "#fff" }}><Icon name="lock" size={22} /></span>
          <span className="grow" style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <span style={{ fontSize: 16, fontWeight: 800 }}>Only {p.clientCount} chosen clients are read</span>
            <span style={{ fontSize: 13, lineHeight: "18px" }}>
              Everyone else is dropped the moment a message arrives and never saved.{p.ignoredCount > 0 ? ` ${p.ignoredCount} ignored so far.` : ""}
            </span>
          </span>
          <Icon name="chevron-right" size={16} stroke={2.4} />
        </Link>

        <ul className="list cards" style={{ gap: 10 }}>
          {p.rows.filter((r) => r.channel === "instagram" || r.channel === "whatsapp").map((r) => (
            <li key={r.channel} className="list-item" style={{ borderRadius: 22, padding: 14, alignItems: "flex-start" }}>
              <ChannelIcon channel={r.channel} />
              <span className="grow" style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                <span className="row" style={{ justifyContent: "space-between", gap: 8 }}>
                  <span style={{ fontSize: 16, fontWeight: 700 }}>{r.name}</span>
                  <span className="pill" style={{ background: BADGE[r.state].bg, color: BADGE[r.state].ink }}>{BADGE[r.state].label}</span>
                </span>
                <span style={{ fontSize: 13, lineHeight: "18px", color: "var(--muted)" }}>{r.note}</span>
                {(r.lastHook !== undefined || r.tech) && (
                  <details className="small muted" style={{ marginTop: 2 }}>
                    <summary style={{ cursor: "pointer" }}>Setup details</summary>
                    {r.tech && <p style={{ margin: "6px 0 0" }}>{r.tech}</p>}
                    {r.lastHook !== undefined && (
                      <span className={`hook-status ${r.lastHook ? (r.lastHook.ok ? "ok" : "bad") : "none"}`}>
                        {r.lastHook ? (
                          <>
                            Last from Meta, <time dateTime={r.lastHook.at}>{r.lastHook.when}</time>: {r.lastHook.result}
                          </>
                        ) : (
                          "Nothing from Meta yet. Message your number to test."
                        )}
                      </span>
                    )}
                  </details>
                )}
                <span className="row" style={{ gap: 8, flexWrap: "wrap", marginTop: 6 }}>
                  {r.state === "manual" && (
                    <Link href="/add" className="btn btn-pill sm btn-amber">
                      <Icon name="share" size={15} stroke={2.2} /> Add a message
                    </Link>
                  )}
                  {r.connect && (
                    <a href={r.connect.href} className="btn btn-pill sm btn-primary">{r.connect.label}</a>
                  )}
                  {r.channel === "whatsapp" && p.waSignup && (
                    <WhatsAppConnect
                      signup={p.waSignup}
                      onDone={(msg) => { showToast(msg); router.push("/import/whatsapp?first=1"); }}
                      onError={(msg) => showToast(msg)}
                    />
                  )}
                  {r.disconnect && (
                    <button type="button" className="btn btn-pill sm" onClick={() => disconnect(r.disconnect!)}>Disconnect</button>
                  )}
                  {(r.channel === "instagram" || r.channel === "whatsapp") && r.state === "on" && (
                    <Link href={`/import/${r.channel}`} className="btn btn-pill sm btn-primary">Add clients from {r.channel === "instagram" ? "Instagram" : "WhatsApp"}</Link>
                  )}
                  {(r.channel === "whatsapp" || r.channel === "instagram") && r.state !== "setup" && (
                    <button type="button" className="btn btn-pill sm" onClick={() => checkWhatsApp(false, r.channel)} disabled={checking}>
                      {checking ? "Checking…" : "Check connection"}
                    </button>
                  )}
                </span>
                {r.history && (
                  <div className="notice peri" style={{ marginTop: 8, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 0 }}>
                    <p style={{ margin: "0 0 8px" }}>
                      Bring in up to 6 months of past chats with your {r.history.clients || ""} WhatsApp client{r.history.clients === 1 ? "" : "s"}. Only clients&apos; chats are kept. WhatsApp allows this once, in the first 24 hours, so pick your clients first.
                    </p>
                    <span className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                      <Link href="/import/whatsapp" className="btn btn-pill sm">Pick clients</Link>
                      <button type="button" className="btn btn-pill sm btn-primary" onClick={askHistory} disabled={historyBusy || !r.history.clients}>
                        {historyBusy ? "Asking…" : "Bring in past chats"}
                      </button>
                    </span>
                  </div>
                )}
                {waCheck && waCheck.channel === r.channel && (
                  <div className="wa-check" role="status">
                    <ul>
                      {waCheck.checks.map((c, i) => (
                        <li key={i} className={c.ok ? "ok" : "bad"}>
                          {c.ok ? <Icon name="check" size={14} stroke={3} /> : <span className="wa-x" aria-hidden="true">!</span>}
                          <span><strong>{c.label}.</strong> {c.detail}</span>
                        </li>
                      ))}
                    </ul>
                    {waCheck.canFix && (
                      <button type="button" className="btn btn-pill sm btn-primary" onClick={() => checkWhatsApp(true, r.channel)} disabled={checking}>
                        {checking ? "Linking…" : r.channel === "instagram" ? "Send this account's DMs to GainsTalk" : "Fix it"}
                      </button>
                    )}
                  </div>
                )}
              </span>
            </li>
          ))}
        </ul>

        <details className="card" style={{ gap: 10 }}>
          <summary style={{ cursor: "pointer", fontSize: 16, fontWeight: 700 }}>Other ways to add messages</summary>
          <p className="small muted" style={{ margin: "4px 0 0" }}>Messenger, TikTok, Trainerize, texts and email.</p>
          <ul className="list" style={{ gap: 8, marginTop: 8 }}>
            {p.rows.filter((r) => r.channel !== "instagram" && r.channel !== "whatsapp").map((r) => (
              <li key={r.channel} className="list-item" style={{ borderRadius: 18, padding: 12, alignItems: "flex-start", background: "var(--bg, #F4F4F8)" }}>
                <ChannelIcon channel={r.channel} />
                <span className="grow" style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                  <span style={{ fontSize: 15, fontWeight: 700 }}>{r.name}</span>
                  <span style={{ fontSize: 13, lineHeight: "18px", color: "var(--muted)" }}>{r.note}</span>
                  {r.state === "manual" && (
                    <Link href="/add" className="btn btn-pill sm btn-amber" style={{ alignSelf: "flex-start", marginTop: 4 }}>
                      <Icon name="share" size={15} stroke={2.2} /> Add a message
                    </Link>
                  )}
                </span>
              </li>
            ))}
          </ul>
        <section aria-labelledby="email-h" style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 8 }}>
          <div className="row">
            <ChannelIcon channel="email" />
            <span className="grow" style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <h2 id="email-h" style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Email</h2>
              <span className="small muted" style={{ lineHeight: "18px" }}>Forward client emails here. Replies still go out from your own address.</span>
            </span>
          </div>
          <div className="row" style={{ gap: 10, height: 52, padding: "0 6px 0 14px", borderRadius: 16, background: "var(--peri-soft)" }}>
            <span className="grow" style={{ fontSize: 15, fontWeight: 700, color: "var(--peri-ink)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.forwarding}</span>
            <button className="btn btn-primary" style={{ height: 40, borderRadius: 12, fontSize: 14, boxShadow: "none" }} onClick={copy}>
              <Icon name="copy" size={15} stroke={2.2} /> Copy
            </button>
          </div>
          {!p.emailReady && <p className="small muted" style={{ margin: 0 }}>Email forwarding isn&apos;t switched on yet.</p>}
        </section>
        </details>

        <section className="card" aria-labelledby="style-h" style={{ gap: 8 }}>
          <h2 id="style-h" style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Drafts</h2>
          <p className="small muted" style={{ margin: 0 }}>{p.ai ? "Replies are drafted in your style." : "Drafts are basic templates right now."}</p>
          {!p.filesReady && p.owner && (
            <p className="small" style={{ margin: 0, color: "var(--coral-ink)", fontWeight: 600 }}>
              Voice notes and check-in photos can&apos;t be saved yet. Add SUPABASE_SECRET_KEY in Vercel.
            </p>
          )}
          <Link href="/onboarding/voice?from=channels" className="btn btn-white">
            <Icon name="sliders" size={18} /> Your texting style
          </Link>
        </section>

        <p className="small muted" style={{ margin: "2px 4px 0", display: "flex", gap: 8 }}>
          <Icon name="lock" size={16} />
          <span>Client messages stay private to your account and are never used to train AI models.</span>
        </p>
        <button className="btn" style={{ background: "transparent", color: "var(--muted)", fontSize: 14 }} onClick={reset}>Start over with demo data</button>
        <Link href="/profile" className="btn btn-white">
          <Icon name="user" size={18} /> Your profile
        </Link>
        <Link href="/team" className="btn btn-white">
          <Icon name="share" size={18} /> Your team
        </Link>
        <form method="post" action="/api/logout" style={{ display: "contents" }}>
          <button type="submit" className="btn" style={{ background: "transparent", color: "var(--muted)", fontSize: 14 }}>Log out</button>
        </form>
      </div>
      <TabBar />
    </main>
  );
}
