"use client";

import { useEffect, useMemo, useState } from "react";
import { quickStats } from "@/lib/quick-stats";

/*
 * The landing page's centrepiece: type a message like a client sends and watch
 * GainsTalk turn it into a client profile and a reply. It uses GainsTalk's own
 * no-AI number reader and runs entirely in the browser. Nothing is sent anywhere.
 */

const EXAMPLES = [
  { label: "Weigh-in", text: "Down to 184 lbs this morning 🙌 but I missed leg day, work's been crazy. Can we move Thursday to Friday?" },
  { label: "Rough week", text: "Honestly rough week. Slept 5 hours most nights and only 4,200 steps today 😩" },
  { label: "Good day", text: "Hit 3 workouts this week! 81.5 kg today and slept 8h. Feeling great" },
];

const DAYS = "(mon|tue|wed|thu|fri|sat|sun)[a-z]*";
const dayName = (d: string) => {
  const k = d.slice(0, 3).toLowerCase();
  return { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" }[k] ?? d;
};

interface Read {
  weight?: { value: number; unit: string };
  sleep?: number;
  steps?: number;
  missed?: string;
  done?: number;
  move?: { from: string; to: string };
  mood?: "rough" | "good";
  question: boolean;
  /** Bits of the message to highlight. */
  marks: string[];
}

function read(text: string): Read {
  const r: Read = { question: text.includes("?"), marks: [] };
  for (const s of quickStats(text)) {
    if (s.kind === "weight") r.weight = { value: s.value, unit: s.unit ?? "lb" };
    if (s.kind === "sleep") r.sleep = s.value;
    if (s.kind === "steps") r.steps = s.value;
  }
  const mark = (re: RegExp) => {
    const m = text.match(re);
    if (m) r.marks.push(m[0]);
    return m;
  };
  mark(/\d{2,3}(?:\.\d)?\s?(?:lbs?|pounds|kgs?|kilos)\b/i);
  mark(/slept\s*(?:for\s*)?\d{1,2}(?:\.\d)?\s*(?:h|hrs?|hours)\b|\d{1,2}(?:\.\d)?\s*(?:h|hrs?|hours)\s*(?:of\s*)?sleep/i);
  mark(/(\d{1,2}(?:[.,]\d{3}|\d{3})|\d{1,2}(?:\.\d)?k)\s*steps/i);
  const missed = mark(/(?:missed|skipped)\s+(?:my\s+|a\s+|the\s+|\d\s+)?(leg day|workouts?|sessions?|the gym|gym|training|cardio)/i);
  if (missed) r.missed = missed[1].toLowerCase();
  const done = mark(/(?:hit|did|finished|crushed|got in)\s+(\d)\s+(?:workouts|sessions|trainings)/i);
  if (done) r.done = Number(done[1]);
  const move = mark(new RegExp(`(?:move|swap|switch|change)\\s+${DAYS}\\s+(?:to|for|with)\\s+${DAYS}`, "i"));
  if (move) r.move = { from: dayName(move[1]), to: dayName(move[2]) };
  if (/rough|crazy|tired|exhausted|stressed|struggl|bad week|😩|😞/i.test(text)) r.mood = "rough";
  else if (/great|proud|amazing|crushed|feeling good|best week|🔥|💪/i.test(text)) r.mood = "good";
  return r;
}

function draft(r: Read): string {
  const parts: string[] = [];
  if (r.weight) parts.push(r.mood === "rough" ? `Thanks for weighing in, ${r.weight.value} ${r.weight.unit} is still moving the right way.` : `${r.weight.value} ${r.weight.unit}, nice work!`);
  else if (r.mood === "rough") parts.push("Thanks for being honest about this week.");
  else if (r.mood === "good") parts.push("Love this energy!");
  if (r.done) parts.push(`${r.done} workouts is exactly the consistency we want.`);
  if (r.missed) parts.push(`Don't stress about the missed ${r.missed === "workouts" || r.missed === "workout" ? "workout" : r.missed}. One week doesn't undo your progress.`);
  if (r.sleep !== undefined && r.sleep < 7) parts.push(`Let's aim for 7 hours of sleep tonight, it'll help more than any workout.`);
  if (r.steps !== undefined && r.steps < 7000) parts.push(`Can we get to 7k steps tomorrow? Even a 20 minute walk counts.`);
  if (r.move) parts.push(`${r.move.to} works, I'll update your plan.`);
  if (!parts.length) parts.push(r.question ? "Good question, let me check and get back to you today." : "Thanks for checking in! How are you feeling about this week?");
  return parts.join(" ");
}

function Highlighted({ text, marks }: { text: string; marks: string[] }) {
  if (!marks.length) return <>{text}</>;
  const re = new RegExp(`(${marks.map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  return (
    <>
      {text.split(re).map((part, i) =>
        marks.some((m) => m.toLowerCase() === part.toLowerCase()) ? <mark key={i}>{part}</mark> : <span key={i}>{part}</span>,
      )}
    </>
  );
}

export default function LiveDemo() {
  const [text, setText] = useState("");
  const [typing, setTyping] = useState(true);
  // Tell the page's visit counter that someone actually tried the demo.
  const used = () => window.dispatchEvent(new Event("gt:demo"));

  // Type the first example once, so the page shows what to do. Skipped for reduced motion.
  useEffect(() => {
    const full = EXAMPLES[0].text;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setText(full);
      setTyping(false);
      return;
    }
    let i = 0;
    const t = setInterval(() => {
      i += 2;
      setText(full.slice(0, i));
      if (i >= full.length) {
        clearInterval(t);
        setTyping(false);
      }
    }, 28);
    return () => clearInterval(t);
  }, []);

  const r = useMemo(() => read(text), [text]);
  const reply = useMemo(() => draft(r), [r]);
  const rows: { label: string; value: string; note?: string }[] = [];
  if (r.weight) rows.push({ label: "Weight", value: `${r.weight.value} ${r.weight.unit}`, note: "Added to her chart" });
  if (r.done) rows.push({ label: "Workouts", value: `${r.done} this week` });
  if (r.missed) rows.push({ label: "Missed", value: r.missed === "workouts" ? "Workouts" : r.missed.charAt(0).toUpperCase() + r.missed.slice(1), note: r.mood === "rough" ? "Busy week" : undefined });
  if (r.sleep !== undefined) rows.push({ label: "Sleep", value: `${r.sleep} h`, note: r.sleep < 7 ? "Below her usual" : undefined });
  if (r.steps !== undefined) rows.push({ label: "Steps", value: r.steps.toLocaleString("en-US") });
  if (r.move) rows.push({ label: "Next session", value: r.move.to, note: `Moved from ${r.move.from}` });

  return (
    <div className="ld">
      <div className="ld-input">
        <label htmlFor="ld-msg" className="ld-label">Type what a client might send you</label>
        <textarea
          id="ld-msg"
          className="ld-text"
          rows={3}
          value={text}
          onChange={(e) => {
            setTyping(false);
            setText(e.target.value);
            used();
          }}
          onFocus={() => setTyping(false)}
          placeholder="e.g. 182 lbs today, slept 6h"
        />
        <div className="ld-chips" role="group" aria-label="Try an example">
          {EXAMPLES.map((ex) => (
            <button key={ex.label} type="button" className="ld-chip" aria-pressed={text === ex.text} onClick={() => { setTyping(false); setText(ex.text); used(); }}>
              {ex.label}
            </button>
          ))}
        </div>
        <p className="ld-note">Runs on your device. Nothing you type is sent anywhere.</p>
      </div>

      <div className="ld-out" aria-live="polite" aria-busy={typing}>
        <div className="ld-bubble">
          <span className="ld-from">Maya, on Instagram</span>
          <p><Highlighted text={text || "…"} marks={r.marks} /></p>
        </div>
        <div className="ld-card">
          <div className="ld-head">
            <span className="ld-av" aria-hidden="true">MJ</span>
            <div>
              <b>Maya Johnson</b>
              <span>{r.question ? "Waiting on your reply" : "Up to date"}</span>
            </div>
          </div>
          {rows.length > 0 ? (
            <dl className="ld-rows">
              {rows.map((row) => (
                <div key={row.label} className="ld-row">
                  <dt>{row.label}</dt>
                  <dd>{row.value}</dd>
                  {row.note && <dd className="ld-rnote">{row.note}</dd>}
                </div>
              ))}
            </dl>
          ) : (
            <p className="ld-empty">Numbers like weight, sleep and steps show up here as you type.</p>
          )}
          <div className="ld-draft">
            <span>Your reply, drafted</span>
            <p>{reply}</p>
            <div className="ld-actions"><i>Edit</i><i className="ld-send">Send</i></div>
          </div>
        </div>
      </div>
    </div>
  );
}
