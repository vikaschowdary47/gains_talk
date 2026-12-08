"use client";

import { useState } from "react";
import type { TeamSettings as Rules } from "@/lib/types";

const ROWS: { key: keyof Rules; label: string; hint: string }[] = [
  { key: "signReplies", label: "Sign replies with the coach's name", hint: "Adds “– Alex” to the end of replies your coaches send." },
  { key: "coachesSeeAllClients", label: "Coaches can see all clients", hint: "View only for clients who aren't theirs. Off: they only see their own." },
];

/** The team admin's two switches. Saves on tap. */
export default function TeamSettings({ initial }: { initial: Rules }) {
  const [rules, setRules] = useState(initial);
  const [error, setError] = useState("");
  const flip = async (key: keyof Rules) => {
    const next = { ...rules, [key]: !rules[key] };
    setRules(next);
    setError("");
    const r = await fetch("/api/team/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [key]: next[key] }) })
      .then((x) => x.json())
      .catch(() => ({}));
    if (!r.ok) {
      setRules(rules);
      setError(r.error ?? "Couldn't save. Try again.");
    }
  };
  return (
    <section className="card" style={{ gap: 14 }}>
      <span style={{ fontSize: 16, fontWeight: 700 }}>Team rules</span>
      {ROWS.map((row) => (
        <div key={row.key} style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
          <span className="grow" style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <span id={`rule-${row.key}`} style={{ fontSize: 15, fontWeight: 600 }}>{row.label}</span>
            <span className="small muted">{row.hint}</span>
          </span>
          <button type="button" role="switch" className="switch" aria-checked={rules[row.key]} aria-labelledby={`rule-${row.key}`} onClick={() => flip(row.key)}>
            <span />
          </button>
        </div>
      ))}
      {error && <p className="small" role="alert" style={{ margin: 0, color: "var(--coral-ink)", fontWeight: 600 }}>{error}</p>}
    </section>
  );
}
