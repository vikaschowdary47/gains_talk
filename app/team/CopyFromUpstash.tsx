"use client";

import { useState } from "react";

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

interface Report {
  coaches: number;
  workspaces: { coach: string; clients: number; messages: number; skipped?: boolean }[];
  checkinLinks: number;
  files: number;
  missingFiles: number;
}

/** One-time button to bring the old Upstash data into Supabase. */
export default function CopyFromUpstash() {
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");

  const run = async (overwrite: boolean) => {
    setBusy(true);
    setError("");
    const r = await fetch("/api/admin/copy-from-upstash", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ overwrite }),
    })
      .then((x) => x.json())
      .catch(() => ({ error: "Couldn't reach the server. Try again." }));
    setBusy(false);
    if (r.report) setReport(r.report);
    else setError(r.error ?? "Something went wrong.");
  };

  const skipped = report?.workspaces.some((w) => w.skipped);

  return (
    <section className="card" style={{ gap: 10 }}>
      <span style={{ fontSize: 16, fontWeight: 700 }}>Copy data from Upstash</span>
      <span className="small muted">
        Brings your clients, messages, coach accounts and files from the old store into Supabase. Upstash isn&apos;t changed, so it&apos;s safe to run again.
      </span>
      {report && (
        <div className="small" role="status" style={{ background: "var(--mint-tint)", color: "var(--mint-ink)", borderRadius: 12, padding: "10px 12px", lineHeight: 1.5 }}>
          {report.workspaces.map((w) => (
            <div key={w.coach}>
              {w.coach === "owner" ? "Your data" : w.coach}: {count(w.clients, "person", "people")}, {count(w.messages, "message", "messages")}{w.skipped ? " (already in Supabase, left as is)" : ""}
            </div>
          ))}
          <div>{count(report.coaches, "coach account", "coach accounts")}, {count(report.checkinLinks, "check-in link", "check-in links")}, {count(report.files, "file", "files")}{report.missingFiles ? `, ${count(report.missingFiles, "file", "files")} missing` : ""}</div>
        </div>
      )}
      {error && <p className="small" role="alert" style={{ margin: 0, color: "var(--coral-ink)", fontWeight: 600 }}>{error}</p>}
      <button type="button" className="btn btn-primary" onClick={() => run(false)} disabled={busy}>
        {busy ? "Copying…" : report ? "Copy again" : "Copy data"}
      </button>
      {skipped && (
        <button type="button" className="btn btn-white" onClick={() => run(true)} disabled={busy}>
          Replace Supabase data with Upstash data
        </button>
      )}
    </section>
  );
}
