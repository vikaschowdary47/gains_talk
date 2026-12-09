"use client";

import { useState } from "react";

interface Msg {
  id: string;
  mine: boolean;
  text: string;
  time: string;
}

/** The client's side of their GainsTalk thread: read the coach's replies, send a message. */
export default function ClientMessages({ token, coach, messages, askEmail }: { token: string; coach: string; messages: Msg[]; askEmail: boolean }) {
  const [list, setList] = useState(messages);
  const [text, setText] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const send = async () => {
    if (!text.trim()) {
      setError("Write a message first.");
      return;
    }
    setBusy(true);
    setError("");
    const r = await fetch(`/api/checkin/${token}/message`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, email: askEmail ? email : undefined }),
    })
      .then((x) => x.json())
      .catch(() => ({ error: "Couldn't send. Check your connection and try again." }));
    setBusy(false);
    if (!r.ok) {
      setError(r.error ?? "Couldn't send. Try again.");
      return;
    }
    setList((l) => [...l, { id: r.id, mine: true, text: text.trim(), time: "Just now" }]);
    setText("");
  };

  return (
    <section className="card" style={{ gap: 12 }} aria-labelledby="msgs-h">
      <h2 id="msgs-h" style={{ fontSize: 18, fontWeight: 800, margin: 0 }}>Message {coach}</h2>
      {list.length > 0 && (
        <div className="stack-sm" style={{ maxHeight: 360, overflowY: "auto" }}>
          {list.map((m) => (
            <div key={m.id} style={{ alignSelf: m.mine ? "flex-end" : "flex-start", maxWidth: "85%", display: "flex", flexDirection: "column", gap: 2 }}>
              <span style={{ padding: "10px 14px", borderRadius: 18, background: m.mine ? "var(--grad)" : "#EEEFF5", color: "var(--ink)", whiteSpace: "pre-wrap", fontSize: 15 }}>{m.text}</span>
              <span className="small muted" style={{ textAlign: m.mine ? "right" : "left" }}>{m.mine ? "You" : coach} · {m.time}</span>
            </div>
          ))}
        </div>
      )}
      <div className="field">
        <label htmlFor="msg" className="sr-only">Your message</label>
        <textarea id="msg" className="input" rows={3} value={text} onChange={(e) => { setText(e.target.value); setError(""); }} placeholder={`Ask ${coach} anything`} style={{ resize: "vertical", padding: 12 }} />
      </div>
      {askEmail && (
        <div className="field">
          <label htmlFor="em">Your email (optional)</label>
          <input id="em" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          <span className="small muted">So you get {coach}&apos;s replies by email.</span>
        </div>
      )}
      {error && <p className="small" role="alert" style={{ margin: 0, color: "var(--coral-ink)", fontWeight: 600 }}>{error}</p>}
      <button type="button" className="btn btn-primary" onClick={send} disabled={busy}>{busy ? "Sending…" : "Send"}</button>
    </section>
  );
}
