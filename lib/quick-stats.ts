import type { Stat } from "./types";

export type QuickStat = Omit<Stat, "id" | "at" | "sourceMessageId">;

/**
 * Catch the common numbers clients send (weight, steps, sleep) with simple
 * patterns, no AI. Used when AI is off, and by the live demo on the landing page.
 */
export function quickStats(text: string): QuickStat[] {
  const out: QuickStat[] = [];
  const w = text.match(/(?:^|[^\d.])(\d{2,3}(?:\.\d)?)\s?(lbs?|pounds|kgs?|kilos)\b/i);
  if (w && !/goal|target|want to|get to|aim/i.test(text)) out.push({ kind: "weight", label: "Weight", value: Number(w[1]), unit: /^k/i.test(w[2]) ? "kg" : "lb" });
  const st = text.match(/(\d{1,2}(?:[.,]\d{3}|\d{3})|\d{1,2}(?:\.\d)?k)\s*steps/i);
  if (st) {
    const raw = st[1].toLowerCase();
    const value = raw.endsWith("k") ? Math.round(parseFloat(raw) * 1000) : Number(raw.replace(/[.,]/g, ""));
    if (value >= 100 && value <= 80000) out.push({ kind: "steps", label: "Steps", value, unit: "steps" });
  }
  const sl = text.match(/slept\s*(?:for\s*)?(\d{1,2}(?:\.\d)?)\s*(?:h|hrs?|hours)\b/i) ?? text.match(/(\d{1,2}(?:\.\d)?)\s*(?:h|hrs?|hours)\s*(?:of\s*)?sleep/i);
  if (sl && Number(sl[1]) <= 14) out.push({ kind: "sleep", label: "Sleep", value: Number(sl[1]), unit: "h" });
  return out;
}
