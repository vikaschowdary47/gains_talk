import "server-only";
import type { BuiltinQuestion, CheckinAnswers, CheckinFormSettings, Contact, CustomQuestionKind, DB, Message, Stat } from "./types";
import { firstName, uid } from "./util";
import { newCheckinToken } from "./accounts";

/** The client's personal check-in link, made on first use. */
export async function checkinUrl(db: DB, client: Contact, origin: string): Promise<string> {
  if (!client.checkinToken) client.checkinToken = await newCheckinToken(db.teamId ?? "owner", client.id);
  return `${(process.env.APP_URL || origin).replace(/\/$/, "")}/checkin/${client.checkinToken}`;
}

const num = (v: unknown, min: number, max: number): number | undefined => {
  // "9,200" is nine thousand two hundred; "82,5" is a European decimal.
  const t = String(v ?? "").trim().replace(/\s/g, "");
  const n = typeof v === "number" ? v : Number(/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) ? t.replace(/,/g, "") : t.replace(",", "."));
  return Number.isFinite(n) && String(v ?? "").trim() !== "" && n >= min && n <= max ? Math.round(n * 10) / 10 : undefined;
};
const text = (v: unknown) => String(v ?? "").trim().slice(0, 1000) || undefined;

/* ---------- The form the coach sets up ---------- */

export const BUILTIN_QUESTIONS: { key: BuiltinQuestion; label: string }[] = [
  { key: "weight", label: "Weight" },
  { key: "workouts", label: "Workouts this week" },
  { key: "steps", label: "Average daily steps" },
  { key: "sleep", label: "Average sleep" },
  { key: "energy", label: "Energy (1–10)" },
  { key: "diet", label: "How on track was eating (1–10)" },
  { key: "wins", label: "Biggest win" },
  { key: "struggles", label: "What they need help with" },
  { key: "photos", label: "Progress photos" },
];
const BUILTIN_KEYS = new Set(BUILTIN_QUESTIONS.map((q) => q.key));
export const MAX_CUSTOM_QUESTIONS = 6;
export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** The coach's form, with defaults for anything not set. */
export function formOf(db: DB): CheckinFormSettings {
  const f = db.settings.checkinForm;
  return { off: f?.off ?? [], custom: f?.custom ?? [], day: f?.day, reminders: f?.reminders ?? false };
}

/** Clean a form the coach sent from the setup screen. */
export function cleanForm(raw: unknown): CheckinFormSettings {
  const r = (raw ?? {}) as Partial<CheckinFormSettings>;
  const kinds: CustomQuestionKind[] = ["text", "number", "scale"];
  const custom = (Array.isArray(r.custom) ? r.custom : [])
    .map((q) => ({
      id: /^[a-z0-9]{4,16}$/i.test(String(q?.id ?? "")) ? String(q.id) : Math.random().toString(36).slice(2, 10),
      label: String(q?.label ?? "").trim().replace(/\s+/g, " ").slice(0, 120),
      kind: kinds.includes(q?.kind as CustomQuestionKind) ? (q.kind as CustomQuestionKind) : "text",
      ...(q?.kind === "number" && String(q?.unit ?? "").trim() ? { unit: String(q.unit).trim().slice(0, 12) } : {}),
    }))
    .filter((q) => q.label)
    .slice(0, MAX_CUSTOM_QUESTIONS);
  const day = Number(r.day);
  return {
    off: (Array.isArray(r.off) ? r.off : []).filter((k): k is BuiltinQuestion => BUILTIN_KEYS.has(k as BuiltinQuestion)),
    custom,
    ...(Number.isInteger(day) && day >= 0 && day <= 6 ? { day } : {}),
    reminders: Boolean(r.reminders) && Number.isInteger(day) && day >= 0 && day <= 6,
  };
}

/** Clean what the form sent; anything out of range, or switched off by the coach, is dropped. */
export function parseAnswers(raw: Record<string, unknown>, form?: CheckinFormSettings): CheckinAnswers {
  const unit = raw.unit === "kg" ? "kg" : "lb";
  const on = (k: BuiltinQuestion) => !form?.off.includes(k);
  const custom = (form?.custom ?? [])
    .map((q) => {
      const v = raw[`q_${q.id}`];
      const value = q.kind === "text" ? text(v) : q.kind === "scale" ? num(v, 1, 10) : num(v, -1e7, 1e7);
      return value === undefined ? null : { id: q.id, label: q.label, kind: q.kind, value, ...(q.unit ? { unit: q.unit } : {}) };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);
  return {
    weight: on("weight") ? num(raw.weight, unit === "kg" ? 25 : 55, unit === "kg" ? 350 : 770) : undefined,
    unit,
    workouts: on("workouts") ? num(raw.workouts, 0, 14) : undefined,
    steps: on("steps") ? num(raw.steps, 0, 100000) : undefined,
    sleep: on("sleep") ? num(raw.sleep, 0, 14) : undefined,
    energy: on("energy") ? num(raw.energy, 1, 10) : undefined,
    diet: on("diet") ? num(raw.diet, 1, 10) : undefined,
    wins: on("wins") ? text(raw.wins) : undefined,
    struggles: on("struggles") ? text(raw.struggles) : undefined,
    ...(custom.length ? { custom } : {}),
  };
}

/** One readable message for the chat and the coach's Today list. */
export function summarize(a: CheckinAnswers, photos: number): string {
  const parts: string[] = [];
  if (a.weight !== undefined) parts.push(`Weight ${a.weight} ${a.unit}`);
  if (a.workouts !== undefined) parts.push(`${a.workouts} workout${a.workouts === 1 ? "" : "s"}`);
  if (a.steps !== undefined) parts.push(`${Math.round(a.steps).toLocaleString("en-US")} steps a day`);
  if (a.sleep !== undefined) parts.push(`sleep ${a.sleep}h`);
  if (a.energy !== undefined) parts.push(`energy ${a.energy}/10`);
  if (a.diet !== undefined) parts.push(`diet ${a.diet}/10`);
  const lines = [`Weekly check-in: ${parts.join(", ") || "no numbers"}.`];
  if (a.wins) lines.push(`Win: ${a.wins}`);
  if (a.struggles) lines.push(`Needs help with: ${a.struggles}`);
  for (const c of a.custom ?? []) lines.push(`${c.label}: ${c.kind === "scale" ? `${c.value}/10` : `${c.value}${c.unit ? ` ${c.unit}` : ""}`}`);
  if (photos) lines.push(`${photos} progress photo${photos === 1 ? "" : "s"} attached.`);
  return lines.join("\n");
}

/** Save a check-in: a message the coach can reply to, plus the numbers on the client's charts. */
export function saveCheckin(db: DB, client: Contact, a: CheckinAnswers, photos: string[]): Message {
  const at = new Date().toISOString();
  const msg: Message = {
    id: uid("ci_"),
    clientId: client.id,
    channel: "checkin",
    direction: "in",
    text: summarize(a, photos.length),
    at,
    status: "needs_reply",
    statsChecked: true,
    checkin: a,
    ...(photos.length ? { photos } : {}),
  };
  db.messages.push(msg);
  const add = (kind: string, label: string, value: number | undefined, unit: string) => {
    if (value === undefined) return;
    const s: Stat = { id: uid("st_"), kind, label, value, unit, at, sourceMessageId: msg.id };
    client.stats = [...(client.stats ?? []), s];
  };
  add("weight", "Weight", a.weight, a.unit ?? "lb");
  add("workouts", "Workouts per week", a.workouts, "workouts");
  add("steps", "Steps", a.steps, "steps");
  add("sleep", "Sleep", a.sleep, "h");
  add("energy", "Energy", a.energy, "/10");
  add("diet", "Diet on track", a.diet, "/10");
  // The coach's own number and 1–10 questions get charts too.
  for (const c of a.custom ?? []) {
    if (typeof c.value === "number") add(`q_${c.id}`, c.label, c.value, c.kind === "scale" ? "/10" : c.unit ?? "");
  }
  return msg;
}

/** What the coach sends with the link. */
export function checkinInvite(client: Contact, url: string): string {
  return `Hey ${firstName(client.name)}! Here's your own page for weekly check-ins (about 2 minutes) and to message me anytime. No app needed, save it: ${url}`;
}
