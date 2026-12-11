import "server-only";
import crypto from "node:crypto";
import type { CheckinAnswers, Contact, DB, Message, Stat } from "./types";
import { summarize } from "./checkin";
import { avatarFor, initialsOf, uid } from "./util";

/**
 * Bring a coach's old check-in spreadsheet into GainsTalk: a Google Forms
 * "Download responses (.csv)" file, a Google Sheet saved as CSV, or any CSV.
 * The browser reads the file and sends one row per check-in, already matched
 * to columns; here each row becomes a past check-in plus chart points.
 * Importing the same file twice adds nothing new.
 */

export const STAT_FIELDS = ["weight", "steps", "sleep", "workouts", "energy", "diet"] as const;
export type StatField = (typeof STAT_FIELDS)[number];

export interface SheetRow {
  name?: string;
  email?: string;
  /** ISO time of the check-in (the form's Timestamp). */
  at: string;
  values: Partial<Record<StatField, number>>;
  unit?: "lb" | "kg";
  /** Written answers, by column title. */
  notes: { label: string; text: string }[];
}

export const MAX_ROWS = 5000;

const STAT_INFO: Record<StatField, { label: string; unit: (r: SheetRow) => string; min: number; max: number }> = {
  weight: { label: "Weight", unit: (r) => r.unit ?? "lb", min: 25, max: 770 },
  steps: { label: "Steps", unit: () => "steps", min: 0, max: 100000 },
  sleep: { label: "Sleep", unit: () => "h", min: 0, max: 14 },
  workouts: { label: "Workouts per week", unit: () => "workouts", min: 0, max: 14 },
  energy: { label: "Energy", unit: () => "/10", min: 1, max: 10 },
  diet: { label: "Diet on track", unit: () => "/10", min: 1, max: 10 },
};

const norm = (s?: string) => (s ?? "").trim().toLowerCase().replace(/^@/, "").replace(/\s+/g, " ");

/** Find the client a row belongs to: email first, then name or Instagram handle. */
function findClient(db: DB, row: SheetRow): Contact | undefined {
  const email = norm(row.email);
  const name = norm(row.name);
  const clients = db.contacts.filter((c) => c.isClient);
  return (
    (email && clients.find((c) => norm(c.email) === email || c.handles.some((h) => h.channel === "email" && norm(h.value) === email))) ||
    (name && clients.find((c) => norm(c.name) === name || c.handles.some((h) => norm(h.value) === name))) ||
    undefined
  );
}

export interface ImportResult {
  rows: number;
  added: number;
  skippedDuplicates: number;
  skippedNoClient: number;
  newClients: number;
  clients: number;
}

/** Who each row belongs to, without saving anything (for the preview). */
export function previewMatches(db: DB, people: { name?: string; email?: string }[]): ("match" | "new")[] {
  return people.map((p) => (findClient(db, { ...p, at: "", values: {}, notes: [] }) ? "match" : "new"));
}

export function importRows(db: DB, rows: SheetRow[], createMissing: boolean): ImportResult {
  const result: ImportResult = { rows: rows.length, added: 0, skippedDuplicates: 0, skippedNoClient: 0, newClients: 0, clients: 0 };
  const known = new Set(db.messages.map((m) => m.externalId).filter(Boolean));
  const touched = new Set<string>();

  for (const row of rows.slice(0, MAX_ROWS)) {
    if (!row.at || Number.isNaN(Date.parse(row.at))) continue;
    let client = findClient(db, row);
    if (!client) {
      const label = row.name?.trim() || row.email?.trim();
      if (!createMissing || !label) {
        result.skippedNoClient++;
        continue;
      }
      client = {
        id: uid("c_"),
        name: label.slice(0, 80),
        initials: initialsOf(label),
        avatar: avatarFor(label),
        handles: [],
        isClient: true,
        goals: [],
        since: new Date(row.at).toLocaleDateString("en-US", { month: "long", year: "numeric" }),
        ...(row.email?.includes("@") ? { email: row.email.trim().toLowerCase() } : {}),
      };
      db.contacts.push(client);
      result.newClients++;
    }
    if (!client.email && row.email?.includes("@")) client.email = row.email.trim().toLowerCase();

    // The same client, time and answers always give the same id, so a second import skips them.
    const key = crypto.createHash("sha256").update(JSON.stringify([client.id, row.at, row.values, row.notes])).digest("hex").slice(0, 24);
    const externalId = `sheet:${key}`;
    if (known.has(externalId)) {
      result.skippedDuplicates++;
      continue;
    }
    known.add(externalId);

    const values: Partial<Record<StatField, number>> = {};
    for (const f of STAT_FIELDS) {
      const v = row.values[f];
      if (typeof v === "number" && Number.isFinite(v) && v >= STAT_INFO[f].min && v <= STAT_INFO[f].max) values[f] = Math.round(v * 10) / 10;
    }
    const notes = row.notes.map((n) => ({ label: n.label.slice(0, 120), text: n.text.trim().slice(0, 1000) })).filter((n) => n.text);
    if (!Object.keys(values).length && !notes.length) continue;

    const answers: CheckinAnswers = {
      ...values,
      unit: row.unit ?? "lb",
      ...(notes.length ? { custom: notes.map((n, i) => ({ id: `n${i}`, label: n.label, kind: "text" as const, value: n.text })) } : {}),
    };
    const msg: Message = {
      id: uid("ci_"),
      clientId: client.id,
      channel: "checkin",
      direction: "in",
      text: summarize(answers, 0).replace(/^Weekly check-in:/, "Imported check-in:"),
      at: new Date(row.at).toISOString(),
      // Old check-ins are history, not something to answer today.
      status: "info",
      statsChecked: true,
      checkin: answers,
      externalId,
    };
    db.messages.push(msg);
    for (const f of STAT_FIELDS) {
      const v = values[f];
      if (v === undefined) continue;
      const stat: Stat = { id: uid("st_"), kind: f, label: STAT_INFO[f].label, value: v, unit: STAT_INFO[f].unit(row), at: msg.at, sourceMessageId: msg.id };
      client.stats = [...(client.stats ?? []), stat];
    }
    client.stats?.sort((a, b) => a.at.localeCompare(b.at));
    touched.add(client.id);
    result.added++;
  }
  result.clients = touched.size;
  return result;
}
