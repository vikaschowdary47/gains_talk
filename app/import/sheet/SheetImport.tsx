"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { Switch, postJSON } from "@/components/ui";

/* ---------- Reading the file (all in the browser) ---------- */

/** RFC 4180 CSV: quoted fields, doubled quotes, commas and line breaks inside quotes. */
function parseCSV(input: string): string[][] {
  const text = input.replace(/^﻿/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

/** Google Forms downloads responses as a .zip with one .csv inside. Read it without any library. */
async function csvFromZip(file: File): Promise<string> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(buf.buffer);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("That zip file looks damaged.");
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  for (let n = 0; n < count; n++) {
    if (view.getUint32(p, true) !== 0x02014b50) break;
    const method = view.getUint16(p + 10, true);
    const size = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (!/\.csv$/i.test(name)) continue;
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const data = buf.subarray(start, start + size);
    if (method === 0) return new TextDecoder().decode(data);
    if (method === 8) {
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      return await new Response(stream).text();
    }
    throw new Error("That zip file uses a format GainsTalk can't open. Unzip it and upload the .csv inside.");
  }
  throw new Error("There's no .csv file inside that zip.");
}

/* ---------- Understanding the columns ---------- */

type Role = "ignore" | "date" | "name" | "email" | "weight" | "steps" | "sleep" | "workouts" | "energy" | "diet" | "note";
const ROLES: { key: Role; label: string }[] = [
  { key: "ignore", label: "Don't import" },
  { key: "date", label: "Date / timestamp" },
  { key: "name", label: "Client name or Instagram" },
  { key: "email", label: "Client email" },
  { key: "weight", label: "Weight" },
  { key: "steps", label: "Steps" },
  { key: "sleep", label: "Sleep (hours)" },
  { key: "workouts", label: "Workouts" },
  { key: "energy", label: "Energy (1–10)" },
  { key: "diet", label: "Diet on track (1–10)" },
  { key: "note", label: "Written answer (keep as a note)" },
];
const STAT_ROLES = ["weight", "steps", "sleep", "workouts", "energy", "diet"] as const;

function guessRole(header: string, samples: string[]): Role {
  const h = header.toLowerCase();
  if (/time ?stamp|^date|submitted|date of/.test(h)) return "date";
  if (/e-?mail/.test(h)) return "email";
  if (/weight|weigh|body ?mass|\bkg\b|\blbs?\b/.test(h)) return "weight";
  if (/step/.test(h)) return "steps";
  if (/sleep/.test(h)) return "sleep";
  if (/workout|session|training days|trained|gym/.test(h)) return "workouts";
  if (/energy/.test(h)) return "energy";
  if (/diet|nutrition|eating|meal plan|adherence|on track/.test(h)) return "diet";
  if (/name|instagram|handle|client|username/.test(h)) return "name";
  const filled = samples.filter((s) => s.trim());
  if (filled.length && filled.every((s) => !/^-?[\d.,]+\s*\w{0,4}$/.test(s.trim()))) return "note";
  return "ignore";
}

const firstNumber = (s: string): number | undefined => {
  const m = s.replace(/(\d),(\d{3})\b/g, "$1$2").match(/-?\d+(?:[.,]\d+)?/);
  return m ? Number(m[0].replace(",", ".")) : undefined;
};

/** Dates as Google Forms and Sheets write them: "12/8/2026 14:03:21", "2026-12-08", or a Sheets day number. */
function parseDate(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const n = Number(s);
    if (n > 30000 && n < 80000) return new Date(Date.UTC(1899, 11, 30) + n * 864e5).toISOString();
  }
  const mdy = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})(?:[ ,T]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap]\.?m\.?)?)?/i);
  if (mdy) {
    let [a, b] = [Number(mdy[1]), Number(mdy[2])];
    if (a > 12 && b <= 12) [a, b] = [b, a]; // day first (e.g. 25/11/2026)
    const year = mdy[3].length === 2 ? 2000 + Number(mdy[3]) : Number(mdy[3]);
    let hour = Number(mdy[4] ?? 12);
    if (mdy[7]) hour = (hour % 12) + (/p/i.test(mdy[7]) ? 12 : 0);
    const d = new Date(year, a - 1, b, hour, Number(mdy[5] ?? 0), Number(mdy[6] ?? 0));
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/* ---------- The screen ---------- */

interface Sheet { file: string; headers: string[]; rows: string[][] }

export default function SheetImport() {
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [roles, setRoles] = useState<Role[]>([]);
  const [unit, setUnit] = useState<"lb" | "kg">("lb");
  const [createMissing, setCreateMissing] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [matches, setMatches] = useState<{ match: number; new: number } | null>(null);
  const [done, setDone] = useState<{ added: number; clients: number; newClients: number; skippedDuplicates: number; skippedNoClient: number } | null>(null);

  const load = async (file: File) => {
    setError(""); setSheet(null); setMatches(null); setDone(null);
    try {
      if (file.size > 15 * 1024 * 1024) throw new Error("That file is over 15 MB. Split it or remove old rows.");
      if (/\.xlsx?$/i.test(file.name)) throw new Error("That's an Excel file. In Google Sheets choose File → Download → Comma-separated values (.csv), then upload that.");
      const text = /\.zip$/i.test(file.name) ? await csvFromZip(file) : await file.text();
      const all = parseCSV(text);
      if (all.length < 2) throw new Error("The file has no rows under the column titles.");
      const headers = all[0].map((h, i) => h.trim() || `Column ${i + 1}`);
      const rows = all.slice(1).map((r) => headers.map((_, i) => (r[i] ?? "").trim()));
      const guessed = headers.map((h, i) => guessRole(h, rows.slice(0, 20).map((r) => r[i])));
      // Only one date / name / email column; keep the first of each.
      const seen = new Set<Role>();
      const fixed = guessed.map((r) => (["date", "name", "email"].includes(r) ? (seen.has(r) ? "ignore" : (seen.add(r), r)) : r));
      setSheet({ file: file.name, headers, rows });
      setRoles(fixed);
      const wi = fixed.indexOf("weight");
      if (wi >= 0) {
        const h = headers[wi].toLowerCase();
        const vals = rows.map((r) => firstNumber(r[wi])).filter((v): v is number => v !== undefined).sort((a, b) => a - b);
        setUnit(/\bkg|kilo/.test(h) ? "kg" : /\blb|pound/.test(h) ? "lb" : vals.length && vals[Math.floor(vals.length / 2)] < 120 ? "kg" : "lb");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't read that file.");
    }
  };

  const mapped = useMemo(() => {
    if (!sheet) return [];
    const col = (r: Role) => roles.indexOf(r);
    const [di, ni, ei] = [col("date"), col("name"), col("email")];
    return sheet.rows.map((r) => {
      const values: Record<string, number> = {};
      let rowUnit = unit;
      STAT_ROLES.forEach((role) => {
        roles.forEach((rr, i) => {
          if (rr !== role || values[role] !== undefined) return;
          const v = firstNumber(r[i] ?? "");
          if (v === undefined) return;
          if (role === "weight") {
            if (/kg|kilo/i.test(r[i])) rowUnit = "kg";
            else if (/lb|pound/i.test(r[i])) rowUnit = "lb";
          }
          values[role] = v;
        });
      });
      const notes = roles.flatMap((rr, i) => (rr === "note" && r[i] ? [{ label: sheet.headers[i], text: r[i] }] : []));
      return {
        name: ni >= 0 ? r[ni] : undefined,
        email: ei >= 0 ? r[ei] : undefined,
        at: di >= 0 ? parseDate(r[di] ?? "") : null,
        unit: rowUnit,
        values,
        notes,
      };
    });
  }, [sheet, roles, unit]);

  const usable = mapped.filter((r) => r.at && (r.name || r.email) && (Object.keys(r.values).length || r.notes.length));
  const missing = !roles.includes("date") ? "Pick which column has the date (Google Forms calls it Timestamp)." : !roles.includes("name") && !roles.includes("email") ? "Pick which column says who the client is: their name, Instagram or email." : "";

  const people = useMemo(() => {
    const m = new Map<string, { name?: string; email?: string }>();
    for (const r of usable) m.set((r.email || r.name || "").toLowerCase().trim(), { name: r.name, email: r.email });
    return [...m.values()];
  }, [usable]);

  const check = async () => {
    setBusy(true);
    const r = await postJSON<{ matches: ("match" | "new")[] }>("/api/import/sheet", { preview: true, people });
    setBusy(false);
    if (r.error) return setError(r.error);
    setMatches({ match: r.matches.filter((x) => x === "match").length, new: r.matches.filter((x) => x === "new").length });
  };

  const run = async () => {
    setBusy(true);
    setError("");
    const r = await postJSON<{ added: number; clients: number; newClients: number; skippedDuplicates: number; skippedNoClient: number }>("/api/import/sheet", { rows: usable, createMissing });
    setBusy(false);
    if (r.error) return setError(r.error);
    setDone(r);
  };

  const setRole = (i: number, role: Role) => {
    setMatches(null);
    setRoles(roles.map((r, j) => (j === i ? role : ["date", "name", "email"].includes(role) && r === role ? "ignore" : r)));
  };

  return (
    <div className="pad stack">
      <Link href="/clients" className="back"><Icon name="chevron-left" size={24} stroke={2.2} /> Clients</Link>
      <div className="stack-sm" style={{ padding: "0 4px" }}>
        <h1 className="display" style={{ fontSize: 30, lineHeight: "34px", fontWeight: 800 }}>Import from a spreadsheet</h1>
        <p className="lead" style={{ margin: 0 }}>Bring in your clients&apos; past check-ins so their charts start with their history.</p>
      </div>

      {done ? (
        <section className="card stack-sm" role="status">
          <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>Imported {done.added} check-in{done.added === 1 ? "" : "s"} for {done.clients} client{done.clients === 1 ? "" : "s"}</h2>
          <ul className="small" style={{ margin: 0, paddingLeft: 18, lineHeight: "22px" }}>
            {done.newClients > 0 && <li>{done.newClients} new client{done.newClients === 1 ? "" : "s"} added</li>}
            {done.skippedDuplicates > 0 && <li>{done.skippedDuplicates} row{done.skippedDuplicates === 1 ? " was" : "s were"} already imported, so skipped</li>}
            {done.skippedNoClient > 0 && <li>{done.skippedNoClient} row{done.skippedNoClient === 1 ? "" : "s"} skipped: not one of your clients</li>}
          </ul>
          <div className="row" style={{ gap: 8 }}>
            <Link href="/clients" className="btn btn-primary grow">See your clients</Link>
            <button type="button" className="btn btn-white" onClick={() => { setDone(null); setSheet(null); }}>Import another</button>
          </div>
        </section>
      ) : (
        <>
          <section className="card stack-sm" aria-labelledby="how-h">
            <h2 id="how-h" style={{ fontSize: 17, fontWeight: 800, margin: 0 }}>1. Download your file</h2>
            <ul className="small" style={{ margin: 0, paddingLeft: 18, lineHeight: "22px" }}>
              <li><b>Google Forms:</b> open the form, Responses, ⋮, Download responses (.csv). Upload the .zip as it is.</li>
              <li><b>Google Sheets:</b> File, Download, Comma-separated values (.csv).</li>
              <li><b>Excel or Numbers:</b> save or export as CSV.</li>
            </ul>
            <label className="btn btn-primary" style={{ cursor: "pointer", marginTop: 4 }}>
              <Icon name="share" size={18} /> {sheet ? `Change file (${sheet.file})` : "Choose the file"}
              <input type="file" accept=".csv,.zip,text/csv,application/zip" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) load(f); e.target.value = ""; }} />
            </label>
            <span className="small muted">The file is read on your device. Only the rows you import are saved.</span>
          </section>

          {sheet && (
            <section className="card stack-sm" aria-labelledby="cols-h">
              <h2 id="cols-h" style={{ fontSize: 17, fontWeight: 800, margin: 0 }}>2. Check the columns</h2>
              <p className="small muted" style={{ margin: 0 }}>{sheet.rows.length} row{sheet.rows.length === 1 ? "" : "s"} found. GainsTalk guessed what each column is; fix any that are wrong.</p>
              <ul className="group" style={{ margin: 0 }}>
                {sheet.headers.map((h, i) => (
                  <li key={i} style={{ alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
                    <span className="grow" style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 160 }}>
                      <span style={{ fontSize: 15, fontWeight: 700 }}>{h}</span>
                      <span className="small muted" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 320 }}>
                        e.g. {sheet.rows.find((r) => r[i])?.[i] || "(empty)"}
                      </span>
                    </span>
                    <label className="sr-only" htmlFor={`role-${i}`}>What is {h}?</label>
                    <select id={`role-${i}`} className="select" value={roles[i]} onChange={(e) => setRole(i, e.target.value as Role)} style={{ width: 230 }}>
                      {ROLES.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
                    </select>
                  </li>
                ))}
              </ul>
              {roles.includes("weight") && (
                <div className="row" style={{ gap: 8, alignItems: "center" }}>
                  <span className="small" style={{ fontWeight: 600 }}>Weights are in</span>
                  {(["lb", "kg"] as const).map((u) => (
                    <button key={u} type="button" aria-pressed={unit === u} onClick={() => setUnit(u)} className="btn btn-pill sm" style={{ background: unit === u ? "var(--ink)" : "#fff", color: unit === u ? "#fff" : "var(--ink)", border: "1px solid var(--line)" }}>{u}</button>
                  ))}
                  <span className="small muted">(a value that says &quot;kg&quot; or &quot;lb&quot; keeps its own unit)</span>
                </div>
              )}
            </section>
          )}

          {sheet && (
            <section className="card stack-sm" aria-labelledby="go-h">
              <h2 id="go-h" style={{ fontSize: 17, fontWeight: 800, margin: 0 }}>3. Import</h2>
              {missing ? (
                <p className="small" style={{ margin: 0, color: "#7A4A00", fontWeight: 600 }}>{missing}</p>
              ) : (
                <>
                  <p className="small" style={{ margin: 0 }}>
                    {usable.length} check-in{usable.length === 1 ? "" : "s"} from {people.length} {people.length === 1 ? "person" : "people"} ready to import
                    {mapped.length - usable.length > 0 ? ` (${mapped.length - usable.length} row${mapped.length - usable.length === 1 ? "" : "s"} skipped: no date, no name, or no answers)` : ""}.
                  </p>
                  {matches ? (
                    <p className="small" style={{ margin: 0 }}>
                      <b>{matches.match}</b> already {matches.match === 1 ? "is a client" : "are clients"}, <b>{matches.new}</b> {matches.new === 1 ? "isn't" : "aren't"} yet.
                    </p>
                  ) : (
                    <button type="button" className="btn btn-white" onClick={check} disabled={busy || usable.length === 0}>Check who&apos;s already a client</button>
                  )}
                  <div className="row" style={{ justifyContent: "space-between", gap: 12 }}>
                    <span className="small" style={{ fontWeight: 600 }}>Add people who aren&apos;t clients yet</span>
                    <Switch checked={createMissing} onChange={setCreateMissing} label="Add people who aren't clients yet" />
                  </div>
                  <button type="button" className="btn btn-primary" onClick={run} disabled={busy || usable.length === 0}>
                    {busy ? "Importing…" : `Import ${usable.length} check-in${usable.length === 1 ? "" : "s"}`}
                  </button>
                  <span className="small muted">Importing the same file again skips rows that are already in.</span>
                </>
              )}
            </section>
          )}
        </>
      )}

      {error && <p role="alert" className="small" style={{ margin: "0 4px", color: "#A8410F", fontWeight: 600 }}>{error}</p>}
    </div>
  );
}
