"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { Switch, Toast, postJSON, useToast } from "@/components/ui";
import type { BuiltinQuestion, CheckinFormSettings, CustomQuestionKind } from "@/lib/types";

const KINDS: { key: CustomQuestionKind; label: string }[] = [
  { key: "text", label: "Written answer" },
  { key: "number", label: "Number" },
  { key: "scale", label: "1 to 10" },
];

const newId = () => Math.random().toString(36).slice(2, 10);

export default function CheckinFormSetup(p: {
  initial: CheckinFormSettings;
  builtins: { key: BuiltinQuestion; label: string }[];
  days: string[];
  maxCustom: number;
  withEmail: number;
  clientCount: number;
  previewUrl: string | null;
}) {
  const [toast, showToast] = useToast();
  const [off, setOff] = useState<BuiltinQuestion[]>(p.initial.off);
  const [custom, setCustom] = useState(p.initial.custom);
  const [day, setDay] = useState<number | undefined>(p.initial.day);
  const [reminders, setReminders] = useState(Boolean(p.initial.reminders));
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  const touch = () => setDirty(true);
  const toggle = (k: BuiltinQuestion, v: boolean) => { setOff(v ? off.filter((x) => x !== k) : [...off, k]); touch(); };
  const edit = (i: number, patch: Partial<(typeof custom)[number]>) => { setCustom(custom.map((q, j) => (j === i ? { ...q, ...patch } : q))); touch(); };

  const save = async () => {
    setSaving(true);
    const r = await postJSON<{ form: CheckinFormSettings }>("/api/checkin-form", { form: { off, custom, day, reminders } });
    setSaving(false);
    if (r.error) return showToast(r.error);
    setCustom(r.form.custom);
    setReminders(Boolean(r.form.reminders));
    setDirty(false);
    showToast("Check-in form saved");
  };

  const onCount = p.builtins.length - off.length + custom.filter((q) => q.label.trim()).length;

  return (
    <div className="pad stack">
      <Toast msg={toast} />
      <Link href="/clients" className="back"><Icon name="chevron-left" size={24} stroke={2.2} /> Clients</Link>
      <div className="stack-sm" style={{ padding: "0 4px" }}>
        <h1 className="display" style={{ fontSize: 30, lineHeight: "34px", fontWeight: 800 }}>Weekly check-in</h1>
        <p className="lead" style={{ margin: 0 }}>
          Clients fill this in on their GainsTalk page, no app or login. Answers land in their Progress charts and on your Today list.
        </p>
        {p.previewUrl && (
          <a href={p.previewUrl} target="_blank" rel="noreferrer" className="small" style={{ color: "var(--primary)", fontWeight: 700 }}>
            See it as a client sees it
          </a>
        )}
      </div>

      <section className="card stack-sm" aria-labelledby="builtin-h">
        <h2 id="builtin-h" style={{ fontSize: 17, fontWeight: 800, margin: 0 }}>Questions</h2>
        <ul className="group" style={{ margin: 0 }}>
          {p.builtins.map((q) => (
            <li key={q.key}>
              <span className="grow" style={{ fontSize: 15, fontWeight: 600 }}>{q.label}</span>
              <Switch checked={!off.includes(q.key)} onChange={(v) => toggle(q.key, v)} label={`Ask about ${q.label}`} />
            </li>
          ))}
        </ul>
      </section>

      <section className="card stack-sm" aria-labelledby="custom-h">
        <h2 id="custom-h" style={{ fontSize: 17, fontWeight: 800, margin: 0 }}>Your own questions</h2>
        <p className="small muted" style={{ margin: 0 }}>Numbers and 1–10 answers get their own chart. Up to {p.maxCustom}.</p>
        {custom.map((q, i) => (
          <div key={q.id} className="stack-sm" style={{ padding: 12, borderRadius: 14, background: "var(--bg, #F4F4F8)" }}>
            <label className="sr-only" htmlFor={`cq-${q.id}`}>Question {i + 1}</label>
            <input id={`cq-${q.id}`} className="input" value={q.label} maxLength={120} placeholder="e.g. Did you hit your protein target?" onChange={(e) => edit(i, { label: e.target.value })} />
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              <label className="sr-only" htmlFor={`ck-${q.id}`}>Answer type</label>
              <select id={`ck-${q.id}`} className="select" value={q.kind} onChange={(e) => edit(i, { kind: e.target.value as CustomQuestionKind })} style={{ flex: 1, minWidth: 140 }}>
                {KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
              </select>
              {q.kind === "number" && (
                <>
                  <label className="sr-only" htmlFor={`cu-${q.id}`}>Unit</label>
                  <input id={`cu-${q.id}`} className="input" value={q.unit ?? ""} maxLength={12} placeholder="Unit, e.g. g" onChange={(e) => edit(i, { unit: e.target.value })} style={{ width: 120 }} />
                </>
              )}
              <button type="button" className="btn btn-white" onClick={() => { setCustom(custom.filter((_, j) => j !== i)); touch(); }}>Remove</button>
            </div>
          </div>
        ))}
        {custom.length < p.maxCustom && (
          <button type="button" className="btn btn-white" onClick={() => { setCustom([...custom, { id: newId(), label: "", kind: "text" }]); touch(); }}>
            <Icon name="plus" /> Add a question
          </button>
        )}
      </section>

      <section className="card stack-sm" aria-labelledby="day-h">
        <h2 id="day-h" style={{ fontSize: 17, fontWeight: 800, margin: 0 }}>Check-in day</h2>
        <label className="sr-only" htmlFor="ci-day">Check-in day</label>
        <select id="ci-day" className="select" value={day ?? ""} onChange={(e) => { setDay(e.target.value === "" ? undefined : Number(e.target.value)); touch(); }}>
          <option value="">Any day</option>
          {p.days.map((d, i) => <option key={d} value={i}>{d}</option>)}
        </select>
        <div className="row" style={{ justifyContent: "space-between", gap: 12, opacity: day === undefined ? 0.5 : 1 }}>
          <span className="small" style={{ fontWeight: 600 }}>
            Email clients a reminder that morning
            <span className="muted" style={{ display: "block", fontWeight: 400 }}>
              {p.withEmail} of {p.clientCount} client{p.clientCount === 1 ? " has" : "s have"} an email saved. Clients without one don&apos;t get a reminder.
            </span>
          </span>
          <Switch checked={reminders && day !== undefined} onChange={(v) => { if (day !== undefined) { setReminders(v); touch(); } }} label="Email reminders on check-in day" />
        </div>
      </section>

      <div className="row" style={{ gap: 8 }}>
        <span className="small muted grow">{onCount} question{onCount === 1 ? "" : "s"} on the form</span>
        <button className="btn btn-primary" onClick={save} disabled={saving || !dirty} style={{ minWidth: 160 }}>{saving ? "Saving…" : dirty ? "Save form" : "Saved"}</button>
      </div>
    </div>
  );
}
