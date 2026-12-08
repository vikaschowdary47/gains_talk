"use client";

import { useState } from "react";
import { Icon } from "@/components/Icon";

export default function InviteButton({ kind, title, hint }: { kind: "team" | "account"; title: string; hint: string }) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const make = async () => {
    setBusy(true);
    const r = await fetch("/api/team/invite", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind }) }).then((x) => x.json()).catch(() => ({}));
    setBusy(false);
    if (r.url) { setUrl(r.url); setCopied(false); }
  };
  const copy = async () => {
    await navigator.clipboard.writeText(url).catch(() => {});
    setCopied(true);
  };
  return (
    <section className="card" style={{ gap: 10 }}>
      <span style={{ fontSize: 16, fontWeight: 700 }}>{title}</span>
      <span className="small muted">{hint}</span>
      {url ? (
        <>
          <code style={{ fontSize: 13, wordBreak: "break-all", background: "var(--bg, #F4F4F8)", padding: "10px 12px", borderRadius: 12 }}>{url}</code>
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn btn-primary" onClick={copy}><Icon name="copy" size={16} stroke={2.2} /> {copied ? "Copied" : "Copy link"}</button>
            <button type="button" className="btn btn-white" onClick={make} disabled={busy}>New link</button>
          </div>
        </>
      ) : (
        <button type="button" className="btn btn-primary" onClick={make} disabled={busy}>{busy ? "Making link…" : "Make invite link"}</button>
      )}
    </section>
  );
}
