/**
 * Rule-based understanding of Hindi / English / Hinglish ledger sentences.
 * Free, deterministic, runs in the browser and on the server. Examples:
 *   "Ramesh ko dhai hazaar udhaar diye"      -> record_gave  ₹2,500  Ramesh
 *   "सुनीता से पाँच सौ मिले"                  -> record_got   ₹500    सुनीता
 *   "Gupta ji ne 1200 wapas kiye UPI se"     -> record_got   ₹1,200  Gupta ji (UPI)
 *   "auto ka kharcha 250"                    -> record_expense ₹250 transport
 *   "Ramesh 15 tareekh tak dega"             -> set_due_date
 *   "pichhli entry hatao"                    -> reverse_last
 */
import type { ExpenseCategory, IsoDate, PaymentMode } from "@/lib/domain/types";
import { parseDates } from "./dates";
import { CATEGORY_WORDS, HONORIFICS, LEX, NOT_NAME, PAYMENT_MODE_WORDS } from "./lexicon";
import { findNumberPhrases, numberPart, type NumberPhrase } from "./numbers";
import { tokenize, type Token } from "./text";
import { emptyInterpretation, type Interpretation } from "./types";

const any = (tokens: Token[], set: Set<string>) => tokens.some((t) => set.has(t.key));
const isEnglishTo = (t: Token) => t.latin === "to" || t.latin === "from";

/** Utterances made only of yes/no words (plus fillers) are confirmations. */
function onlyFrom(tokens: Token[], set: Set<string>) {
  const filler = new Set([
    "bai",
    "baiya",
    "plese",
    "plz",
    "ji",
    "he",
    "hen",
    "ho",
    "ok",
    "to",
    "do",
    "karo",
    "kar",
    "kardo",
    "isko",
    "ye",
    "yeh",
  ]);
  return tokens.length > 0 && tokens.every((t) => set.has(t.key) || filler.has(t.key));
}

function nameLike(t: Token | undefined, consumed: Set<number>): boolean {
  if (!t || consumed.has(t.i)) return false;
  if (NOT_NAME.has(t.key) || numberPart(t)) return false;
  if (CATEGORY_WORDS.some(([, s]) => s.has(t.key))) return false;
  if (PAYMENT_MODE_WORDS.some(([, s]) => s.has(t.key))) return false;
  if (t.raw === "₹" || t.key.length < 2) return false;
  return /[\p{L}]/u.test(t.raw);
}

/** Collect a customer mention: up to 3 name-like tokens (+ trailing honorific). */
function mentionBefore(tokens: Token[], p: number, consumed: Set<number>): Token[] {
  const out: Token[] = [];
  let i = p - 1;
  while (i >= 0 && out.length < 4) {
    const t = tokens[i]!;
    if (HONORIFICS.has(t.key) && out.length === 0 && i > 0 && nameLike(tokens[i - 1], consumed)) {
      out.unshift(t);
    } else if (nameLike(t, consumed)) {
      out.unshift(t);
    } else break;
    i--;
  }
  return out.filter((t, idx) => idx > 0 || !HONORIFICS.has(t.key));
}
function mentionAfter(tokens: Token[], p: number, consumed: Set<number>): Token[] {
  const out: Token[] = [];
  for (let i = p + 1; i < tokens.length && out.length < 3; i++) {
    const t = tokens[i]!;
    if (nameLike(t, consumed) || (out.length > 0 && HONORIFICS.has(t.key))) out.push(t);
    else break;
  }
  return out;
}

function extractMention(tokens: Token[], consumed: Set<number>): Token[] {
  // 1. Hindi postpositions: "<name> ko/se/ne/ke"; English "to/from <name>".
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    const post = LEX.ko.has(t.key) || LEX.se.has(t.key) || LEX.ne.has(t.key) || LEX.ke.has(t.key);
    if (!post || consumed.has(i)) continue;
    const m = isEnglishTo(t)
      ? mentionAfter(tokens, i, consumed)
      : mentionBefore(tokens, i, consumed);
    if (m.length > 0) return m;
  }
  // 2. A name at the start: "Ramesh 500 le gaya", "Sunita paid 2000".
  const lead = mentionAfter(tokens, -1, consumed);
  if (lead.length > 0) return lead;
  // 3. English verb first: "Gave Ramesh 500", "Received 500 from ..." handled above.
  for (let i = 0; i < tokens.length; i++) {
    if (LEX.give.has(tokens[i]!.key) || LEX.got.has(tokens[i]!.key)) {
      const m = mentionAfter(tokens, i, consumed);
      if (m.length > 0) return m;
    }
  }
  return [];
}

function chooseAmount(
  tokens: Token[],
  phrases: NumberPhrase[],
): { phrase: NumberPhrase | null; ambiguous: boolean; correction: boolean } {
  if (phrases.length === 0) return { phrase: null, ambiguous: false, correction: false };
  // Correction: "500 nahi 600" -> the amount after "nahi" wins.
  for (let k = phrases.length - 1; k > 0; k--) {
    const between = tokens.slice(phrases[k - 1]!.end + 1, phrases[k]!.start);
    if (between.some((t) => LEX.nahi.has(t.key))) {
      return { phrase: phrases[k]!, ambiguous: false, correction: true };
    }
  }
  if (phrases.length === 1) return { phrase: phrases[0]!, ambiguous: false, correction: false };
  const withCurrency = phrases.filter((p) => {
    const before = tokens[p.start - 1];
    const after = tokens[p.end + 1];
    return (
      (before && (before.raw === "₹" || LEX.currency.has(before.key))) ||
      (after && LEX.currency.has(after.key))
    );
  });
  if (withCurrency.length === 1)
    return { phrase: withCurrency[0]!, ambiguous: false, correction: false };
  return { phrase: null, ambiguous: true, correction: false };
}

function detectCategory(tokens: Token[], expenseSaid: boolean): ExpenseCategory | null {
  for (const [cat, words] of CATEGORY_WORDS) {
    if (cat === "stock" && !expenseSaid) continue; // "maal le gaya" is a customer taking goods
    if (any(tokens, words)) {
      // "dukaan ka bhada" is rent, "gaadi bhada" transport
      if (cat === "transport" && any(tokens, CATEGORY_WORDS[0]![1])) return "rent";
      return cat;
    }
  }
  return null;
}

function detectMode(tokens: Token[]): PaymentMode | null {
  for (const [mode, words] of PAYMENT_MODE_WORDS) if (any(tokens, words)) return mode;
  return null;
}

export function interpretRules(text: string, today: IsoDate): Interpretation {
  const tokens = tokenize(text);
  const result = emptyInterpretation();
  if (tokens.length === 0) return result;

  // Pure confirmations / denials.
  if (onlyFrom(tokens, LEX.yes)) return { ...result, intent: "confirm" };
  if (onlyFrom(tokens, LEX.no)) return { ...result, intent: "deny" };

  const dates = parseDates(tokens, today);
  const phrases = findNumberPhrases(tokens).filter(
    (p) => ![...Array(p.end - p.start + 1)].some((_, k) => dates.consumed.has(p.start + k)),
  );
  const amountPick = chooseAmount(tokens, phrases);
  const consumed = new Set(dates.consumed);
  phrases.forEach((p) => {
    for (let k = p.start; k <= p.end; k++) consumed.add(k);
  });
  const mention = extractMention(tokens, consumed);

  const f = {
    udhaar: any(tokens, LEX.udhaar),
    give: any(tokens, LEX.give),
    take: any(tokens, LEX.take),
    went: any(tokens, LEX.went),
    got: any(tokens, LEX.got),
    expense: any(tokens, LEX.expense),
    baaki: any(tokens, LEX.baaki),
    write: any(tokens, LEX.write),
    // "5 tareekh ko" marks a date, not a customer.
    ko: tokens.some((t) => LEX.ko.has(t.key) && t.latin !== "to" && !dates.consumed.has(t.i - 1)),
    toEn: tokens.some((t) => t.latin === "to"),
    se: any(tokens, LEX.se),
    ne: any(tokens, LEX.ne),
    self: any(tokens, LEX.self),
    query: any(tokens, LEX.query),
    undo: any(tokens, LEX.undo),
    last: any(tokens, LEX.last) || any(tokens, LEX.entry),
    help: any(tokens, LEX.help),
    future: any(tokens, LEX.future),
  };

  const category = detectCategory(tokens, f.expense);
  const base: Interpretation = {
    ...result,
    amount: amountPick.phrase
      ? { paise: amountPick.phrase.paise, text: amountPick.phrase.text }
      : null,
    amountAmbiguous: amountPick.ambiguous,
    partyMention: mention.length ? mention.map((t) => t.raw).join(" ") : null,
    entryDate: dates.entry ? { date: dates.entry.date, text: dates.entry.text } : null,
    dueDate: dates.due ? { date: dates.due.date, text: dates.due.text } : null,
    dateAmbiguous: dates.ambiguous
      ? { text: dates.ambiguous.text, past: dates.ambiguous.past, future: dates.ambiguous.future }
      : null,
    category,
    paymentMode: detectMode(tokens),
    correction: amountPick.correction,
  };
  const hasAmount = base.amount !== null || base.amountAmbiguous;

  if (f.help && !hasAmount) return { ...base, intent: "help" };
  if (f.undo && f.last && !hasAmount) return { ...base, intent: "reverse_last" };
  if (f.query && !hasAmount) return { ...base, intent: "query" };

  // The user borrowed money: "maine Ramesh se udhaar liya" (out of scope).
  if (f.self && f.se && f.take && f.udhaar) return { ...base, intent: "payable" };

  // Expenses. "Ramesh ko 200 ki chai di" is credit to a customer, but
  // "mistri ko 600 diye" / "Raju ko tankhwah di" pay staff (expenses).
  const expenseCategory = category && category !== "stock" ? category : null;
  const givenToSomeone =
    !!base.partyMention &&
    (f.ko || f.toEn) &&
    f.give &&
    expenseCategory !== "salary" &&
    expenseCategory !== "repairs";
  if (f.expense || (expenseCategory && !givenToSomeone && !f.udhaar && !(f.got && f.se))) {
    return { ...base, intent: "record_expense", partyMention: null };
  }

  // Credit given vs payment received
  let gave = 0;
  let got = 0;
  if (f.udhaar) gave += 2;
  if (f.ko && f.give) gave += 2;
  if (f.toEn && f.give) gave += 2;
  if ((f.ne || (!f.se && !f.self)) && (f.take || f.went) && !f.got) gave += 2;
  if (f.baaki) gave += 1;
  if (f.write) gave += 1;
  if (f.give && !f.ne && !f.se && !f.ko && !f.toEn) gave += 1;

  const pastSaid = any(tokens, LEX.past);
  // "5 december tak wapas karega" talks about a FUTURE payment (a due date).
  const gotNow = f.got && !f.future;
  if (gotNow) got += 2;
  if (f.se && (f.take || gotNow)) got += 2;
  if (f.ne && f.give && !f.udhaar) got += 2;
  // "500 aa gaye" (money came in)
  if (tokens.some((t, i) => t.key === "a" && LEX.went.has(tokens[i + 1]?.key ?? ""))) got += 2;
  // "Ramesh ne GPay kiya 500"
  if ((f.ne || f.se) && base.paymentMode && !f.udhaar) got += 1;

  // "Irfan 20 december tak 1200 dega": a promise to pay later -> due date.
  if (base.dueDate && base.partyMention && f.future && !pastSaid && gave <= 2 && !f.udhaar) {
    return { ...base, intent: "set_due_date" };
  }

  if (!hasAmount && base.dueDate && base.partyMention && (gave > 0 || f.future)) {
    return { ...base, intent: "set_due_date" };
  }
  if (gave > got) return { ...base, intent: "record_gave" };
  if (got > gave) return { ...base, intent: "record_got" };
  return { ...base, intent: hasAmount ? "record_unclear" : "unknown" };
}
