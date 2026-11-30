/**
 * Relative date understanding (IST calendar dates).
 *  - entry dates (past):  aaj, kal (+past tense), parso, "3 din pehle", "5 tareekh ko", weekday names
 *  - due dates (future):  kal (+future tense), "7 din mein", "ek hafte mein", "agle hafte",
 *                         "agle mahine", "15 tareekh tak", "15 december tak", weekday + tak
 * "kal" means both yesterday and tomorrow in Hindi: it is resolved from the
 * verb tense, otherwise reported as ambiguous so the assistant can ask.
 */
import { addDays, dayOfWeek, isIsoDate } from "@/lib/domain/dates";
import type { IsoDate } from "@/lib/domain/types";
import { LEX } from "./lexicon";
import { findNumberPhrases } from "./numbers";
import { keySet, type Token } from "./text";

const MONTHS: [number, Set<string>][] = [
  [1, keySet("january", "jan", "janvari", "जनवरी")],
  [2, keySet("february", "feb", "farvari", "फरवरी", "फ़रवरी")],
  [3, keySet("march", "mar", "march", "मार्च")],
  [4, keySet("april", "apr", "aprail", "अप्रैल")],
  [5, keySet("may", "mai", "मई")],
  [6, keySet("june", "jun", "जून")],
  [7, keySet("july", "jul", "julai", "जुलाई")],
  [8, keySet("august", "aug", "agast", "अगस्त")],
  [9, keySet("september", "sep", "sept", "sitambar", "सितंबर", "सितम्बर")],
  [10, keySet("october", "oct", "aktubar", "अक्टूबर", "अक्तूबर")],
  [11, keySet("november", "nov", "navambar", "नवंबर", "नवम्बर")],
  [12, keySet("december", "dec", "disambar", "दिसंबर", "दिसम्बर")],
];

// 0 = Sunday
const WEEKDAYS: [number, Set<string>][] = [
  [0, keySet("ravivar", "itvar", "itwar", "रविवार", "इतवार", "sunday", "sun")],
  [1, keySet("somvar", "somwar", "सोमवार", "monday", "mon")],
  [2, keySet("mangalvar", "mangalwar", "मंगलवार", "tuesday", "tue")],
  [3, keySet("budhvar", "budhwar", "बुधवार", "wednesday", "wed")],
  [4, keySet("guruvar", "guruwar", "brihaspativar", "गुरुवार", "बृहस्पतिवार", "thursday", "thu")],
  [5, keySet("shukravar", "shukrawar", "शुक्रवार", "friday", "fri")],
  [6, keySet("shanivar", "shaniwar", "शनिवार", "saturday", "sat")],
];

export interface DateFinding {
  date: IsoDate;
  role: "entry" | "due";
  text: string;
  /** Token indices consumed (so numbers in dates are not taken as amounts). */
  tokens: number[];
}

export interface DateResult {
  entry: DateFinding | null;
  due: DateFinding | null;
  /** "kal"/"parso" without a clear tense: both readings are offered. */
  ambiguous: { text: string; past: IsoDate; future: IsoDate; tokens: number[] } | null;
  consumed: Set<number>;
}

const has = (set: Set<string>, t: Token | undefined) => !!t && set.has(t.key);

export function detectTense(tokens: Token[]): "past" | "future" | null {
  const past = tokens.some((t) => LEX.past.has(t.key));
  const future = tokens.some((t) => LEX.future.has(t.key));
  if (past && !future) return "past";
  if (future && !past) return "future";
  return null;
}

/** Most recent date (<= today) with the given day of month. */
function pastDayOfMonth(today: IsoDate, day: number): IsoDate | null {
  for (let back = 0; back <= 62; back++) {
    const d = addDays(today, -back);
    if (Number(d.slice(8, 10)) === day) return d;
  }
  return null;
}
/** Next date (>= today) with the given day of month. */
function nextDayOfMonth(today: IsoDate, day: number): IsoDate | null {
  for (let ahead = 0; ahead <= 62; ahead++) {
    const d = addDays(today, ahead);
    if (Number(d.slice(8, 10)) === day) return d;
  }
  return null;
}
function monthDay(today: IsoDate, month: number, day: number, future: boolean): IsoDate | null {
  const y = Number(today.slice(0, 4));
  for (const year of future ? [y, y + 1] : [y, y - 1]) {
    const d = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    if (!isIsoDate(d)) continue;
    if (future ? d >= today : d <= today) return d;
  }
  return null;
}
function weekdayDate(today: IsoDate, weekday: number, future: boolean): IsoDate {
  const cur = dayOfWeek(today);
  if (future) return addDays(today, (weekday - cur + 7) % 7 || 7);
  return addDays(today, -((cur - weekday + 7) % 7 || 7));
}

export function parseDates(tokens: Token[], today: IsoDate): DateResult {
  const res: DateResult = { entry: null, due: null, ambiguous: null, consumed: new Set() };
  const tense = detectTense(tokens);
  const numbers = findNumberPhrases(tokens);
  const numberAt = (i: number) => numbers.find((n) => n.start <= i && n.end >= i);
  const text = (from: number, to: number) =>
    tokens
      .slice(from, to + 1)
      .map((t) => t.raw)
      .join(" ");

  // Is there a "by / within / after" marker right after position i?
  const dueMarkerAfter = (i: number) =>
    has(LEX.tak, tokens[i + 1]) || has(LEX.mein, tokens[i + 1]) || has(LEX.baad, tokens[i + 1]);
  const consume = (from: number, to: number) => {
    const idx: number[] = [];
    for (let k = from; k <= to; k++) {
      res.consumed.add(k);
      idx.push(k);
    }
    return idx;
  };
  const set = (role: "entry" | "due", date: IsoDate, from: number, to: number) => {
    let end = to;
    if (role === "due" && dueMarkerAfter(to)) end = to + 1;
    const f: DateFinding = { date, role, text: text(from, end), tokens: consume(from, end) };
    if (role === "entry" && !res.entry) res.entry = f;
    if (role === "due" && !res.due) res.due = f;
  };

  for (let i = 0; i < tokens.length; i++) {
    if (res.consumed.has(i)) continue;
    const t = tokens[i]!;
    const prev = tokens[i - 1];

    // aaj / today
    if (LEX.today.has(t.key) && t.key !== "abi") {
      set(dueMarkerAfter(i) ? "due" : "entry", today, i, i);
      continue;
    }
    // explicit yesterday / tomorrow (English or "beeta kal"/"aane wala kal")
    if (t.key === "yesterday") {
      set("entry", addDays(today, -1), i, i);
      continue;
    }
    if (t.key === "tomorow" || t.key === "tomorrow") {
      set("due", addDays(today, 1), i, i);
      continue;
    }
    // kal / parso
    if (LEX.kal.has(t.key) || LEX.parso.has(t.key)) {
      const n = LEX.kal.has(t.key) ? 1 : 2;
      if (has(LEX.yesterday, prev)) {
        set("entry", addDays(today, -n), i - 1, i);
      } else if (has(LEX.tomorrow, prev) || dueMarkerAfter(i) || tense === "future") {
        set("due", addDays(today, n), i, i);
      } else if (tense === "past") {
        set("entry", addDays(today, -n), i, i);
      } else if (!res.ambiguous) {
        res.ambiguous = {
          text: t.raw,
          past: addDays(today, -n),
          future: addDays(today, n),
          tokens: consume(i, i),
        };
      }
      continue;
    }
    // agle hafte / agle mahine / next week
    if (has(LEX.agla, t) && (has(LEX.hafta, tokens[i + 1]) || has(LEX.mahina, tokens[i + 1]))) {
      const days = has(LEX.hafta, tokens[i + 1]) ? 7 : 30;
      set("due", addDays(today, days), i, i + 1);
      continue;
    }
    // weekday names
    const wd = WEEKDAYS.find(([, s]) => s.has(t.key));
    if (wd && t.key !== "sat") {
      const future = dueMarkerAfter(i) || tense === "future" || has(LEX.agla, prev);
      const from = has(LEX.agla, prev) ? i - 1 : i;
      set(future ? "due" : "entry", weekdayDate(today, wd[0], future), from, i);
      continue;
    }

    // number-based expressions
    const num = numberAt(i);
    if (!num || num.start !== i) continue;
    const after = tokens[num.end + 1];
    const value = num.rupees;
    if (!Number.isInteger(value)) continue;

    // N din / hafte / mahine + (pehle | mein | baad | tak)
    if (has(LEX.din, after) || has(LEX.hafta, after) || has(LEX.mahina, after)) {
      const unit = has(LEX.din, after) ? 1 : has(LEX.hafta, after) ? 7 : 30;
      const marker = tokens[num.end + 2];
      if (has(LEX.pehle, marker)) {
        set("entry", addDays(today, -value * unit), num.start, num.end + 2);
      } else {
        set("due", addDays(today, value * unit), num.start, num.end + 1);
      }
      i = num.end + 1;
      continue;
    }
    // N tareekh  /  N <month>
    if (value >= 1 && value <= 31) {
      const month = MONTHS.find(([, s]) => has(s, after));
      if (month) {
        const future = dueMarkerAfter(num.end + 1) || tense === "future";
        const d = monthDay(today, month[0], value, future);
        if (d) set(future ? "due" : "entry", d, num.start, num.end + 1);
        i = num.end + 1;
        continue;
      }
      if (has(LEX.tareekh, after)) {
        const future = dueMarkerAfter(num.end + 1) || tense === "future";
        const d = future ? nextDayOfMonth(today, value) : pastDayOfMonth(today, value);
        if (d) set(future ? "due" : "entry", d, num.start, num.end + 1);
        i = num.end + 1;
        continue;
      }
    }
  }
  return res;
}
