import type { Contact } from "./types";

/** Countries a client can be in: code -> name. Flags are drawn from the code. */
export const COUNTRIES: Record<string, string> = {
  US: "United States", CA: "Canada", MX: "Mexico", BR: "Brazil", AR: "Argentina", CL: "Chile", CO: "Colombia", PE: "Peru",
  GB: "United Kingdom", IE: "Ireland", FR: "France", DE: "Germany", ES: "Spain", PT: "Portugal", IT: "Italy", NL: "Netherlands",
  BE: "Belgium", CH: "Switzerland", AT: "Austria", SE: "Sweden", NO: "Norway", DK: "Denmark", FI: "Finland", PL: "Poland",
  GR: "Greece", TR: "Turkey", RU: "Russia", UA: "Ukraine", RO: "Romania", CZ: "Czechia", HU: "Hungary",
  IN: "India", PK: "Pakistan", BD: "Bangladesh", LK: "Sri Lanka", NP: "Nepal", AE: "United Arab Emirates", SA: "Saudi Arabia",
  QA: "Qatar", KW: "Kuwait", BH: "Bahrain", OM: "Oman", IL: "Israel", EG: "Egypt", ZA: "South Africa", NG: "Nigeria",
  KE: "Kenya", GH: "Ghana", MA: "Morocco", SG: "Singapore", MY: "Malaysia", ID: "Indonesia", PH: "Philippines",
  TH: "Thailand", VN: "Vietnam", CN: "China", HK: "Hong Kong", JP: "Japan", KR: "South Korea", TW: "Taiwan",
  AU: "Australia", NZ: "New Zealand",
};

/** Dialing codes, longest first so +971 wins over +97. */
const DIAL: [string, string][] = ([
  ["1", "US"], ["44", "GB"], ["353", "IE"], ["33", "FR"], ["49", "DE"], ["34", "ES"], ["351", "PT"], ["39", "IT"],
  ["31", "NL"], ["32", "BE"], ["41", "CH"], ["43", "AT"], ["46", "SE"], ["47", "NO"], ["45", "DK"], ["358", "FI"],
  ["48", "PL"], ["30", "GR"], ["90", "TR"], ["7", "RU"], ["380", "UA"], ["40", "RO"], ["420", "CZ"], ["36", "HU"],
  ["91", "IN"], ["92", "PK"], ["880", "BD"], ["94", "LK"], ["977", "NP"], ["971", "AE"], ["966", "SA"], ["974", "QA"],
  ["965", "KW"], ["973", "BH"], ["968", "OM"], ["972", "IL"], ["20", "EG"], ["27", "ZA"], ["234", "NG"], ["254", "KE"],
  ["233", "GH"], ["212", "MA"], ["65", "SG"], ["60", "MY"], ["62", "ID"], ["63", "PH"], ["66", "TH"], ["84", "VN"],
  ["86", "CN"], ["852", "HK"], ["81", "JP"], ["82", "KR"], ["886", "TW"], ["61", "AU"], ["64", "NZ"], ["52", "MX"],
  ["55", "BR"], ["54", "AR"], ["56", "CL"], ["57", "CO"], ["51", "PE"],
] as [string, string][]).sort((a, b) => b[0].length - a[0].length);

/** Country from an international phone number like +44 7700 900123, if it can tell. */
export function countryFromPhone(phone: string): string | undefined {
  const digits = phone.replace(/[^\d+]/g, "");
  if (!digits.startsWith("+") && !/^00/.test(digits)) return undefined;
  const n = digits.replace(/^\+|^00/, "");
  return DIAL.find(([code]) => n.startsWith(code))?.[1];
}

/** The client's country: set by the coach, else guessed from a WhatsApp or text number. */
export function countryOf(c: Contact): string | undefined {
  if (c.country) return c.country;
  for (const h of c.handles ?? []) {
    if (h.channel === "whatsapp" || h.channel === "texts") {
      // WhatsApp numbers are always international, stored as digits without "+".
      const value = h.channel === "whatsapp" && !h.value.startsWith("+") ? `+${h.value}` : h.value;
      const guess = countryFromPhone(value);
      if (guess) return guess;
    }
  }
  return undefined;
}

/** "🇬🇧" from "GB". */
export function flag(code: string): string {
  return code.toUpperCase().replace(/./g, (ch) => String.fromCodePoint(127397 + ch.charCodeAt(0)));
}

/** The client's phone: saved by the coach, else their WhatsApp number. */
export function phoneOf(c: Contact): { phone?: string; guessed: boolean } {
  if (c.phone) return { phone: c.phone, guessed: false };
  const wa = c.handles?.find((h) => h.channel === "whatsapp" && /^\+?\d{7,15}$/.test(h.value.replace(/[\s-]/g, "")));
  return wa ? { phone: wa.value.startsWith("+") ? wa.value : `+${wa.value}`, guessed: true } : { guessed: false };
}
