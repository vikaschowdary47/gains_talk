import "server-only";
import type { CheckinAnswers, Contact, DB, Message, Stat } from "./types";
import { firstName, uid } from "./util";
import { newCheckinToken } from "./accounts";

/** The client's personal check-in link, made on first use. */
export async function checkinUrl(db: DB, client: Contact, origin: string): Promise<string> {
  if (!client.checkinToken) client.checkinToken = await newCheckinToken(db.teamId ?? "owner", client.id);
  return `${(process.env.APP_URL || origin).replace(/\/$/, "")}/checkin/${client.checkinToken}`;
}

const num = (v: unknown, min: number, max: number): number | undefined => {
  const n = typeof v === "number" ? v : Number(String(v ?? "").replace(",", ".").trim());
  return Number.isFinite(n) && String(v ?? "").trim() !== "" && n >= min && n <= max ? Math.round(n * 10) / 10 : undefined;
};
const text = (v: unknown) => String(v ?? "").trim().slice(0, 1000) || undefined;

/** Clean what the form sent; anything out of range is dropped. */
export function parseAnswers(raw: Record<string, unknown>): CheckinAnswers {
  const unit = raw.unit === "kg" ? "kg" : "lb";
  return {
    weight: num(raw.weight, unit === "kg" ? 25 : 55, unit === "kg" ? 350 : 770),
    unit,
    workouts: num(raw.workouts, 0, 14),
    sleep: num(raw.sleep, 0, 14),
    energy: num(raw.energy, 1, 10),
    diet: num(raw.diet, 1, 10),
    wins: text(raw.wins),
    struggles: text(raw.struggles),
  };
}

/** One readable message for the chat and the coach's Today list. */
export function summarize(a: CheckinAnswers, photos: number): string {
  const parts: string[] = [];
  if (a.weight !== undefined) parts.push(`Weight ${a.weight} ${a.unit}`);
  if (a.workouts !== undefined) parts.push(`${a.workouts} workout${a.workouts === 1 ? "" : "s"}`);
  if (a.sleep !== undefined) parts.push(`sleep ${a.sleep}h`);
  if (a.energy !== undefined) parts.push(`energy ${a.energy}/10`);
  if (a.diet !== undefined) parts.push(`diet ${a.diet}/10`);
  const lines = [`Weekly check-in: ${parts.join(", ") || "no numbers"}.`];
  if (a.wins) lines.push(`Win: ${a.wins}`);
  if (a.struggles) lines.push(`Needs help with: ${a.struggles}`);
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
  add("sleep", "Sleep", a.sleep, "h");
  add("energy", "Energy", a.energy, "/10");
  add("diet", "Diet on track", a.diet, "/10");
  return msg;
}

/** What the coach sends with the link. */
export function checkinInvite(client: Contact, url: string): string {
  return `Hey ${firstName(client.name)}! Here's your own page for weekly check-ins (about 2 minutes) and to message me anytime. No app needed, save it: ${url}`;
}
