/**
 * Deterministic Indian number parser (no LLM). Understands:
 *  - digits: 500, 2500, 2,50,000 (commas removed earlier), 99.50, 1.5k
 *  - Hindi number words 1-99 in Latin or Devanagari: ek, do, teen ... ninyanve
 *  - English number words: one ... ninety-nine
 *  - multipliers: sau/so (100), hazaar (1,000), lakh (1,00,000), crore; hundred,
 *    thousand, k
 *  - fractions: dedh (1.5), dhai (2.5), aadha (0.5); sava (+¼), saade (+½), paune (−¼)
 * Examples: "dedh sau" = 150, "dhai hazaar" = 2500, "saade teen sau" = 350,
 * "sava do lakh" = 225000, "paune paanch hazaar" = 4750, "do hazaar paanch sau" = 2500.
 */
import { looseForm, type Token } from "./text";
import { toLatin } from "./transliterate";

const HINDI_1_TO_99: string[][] = [
  [],
  ["ek", "ik"],
  ["do", "doh"],
  ["teen", "tin"],
  ["char", "chaar", "chār"],
  ["paanch", "panch", "paanc", "paach"],
  ["chhe", "chhah", "chhai", "che", "chah", "chhay", "chheh", "chhaha"],
  ["saat", "sat"],
  ["aath", "ath", "aat"],
  ["nau", "nao", "nav"],
  ["das", "dus"],
  ["gyarah", "gyaarah", "gyara", "gyaara", "igyarah"],
  ["barah", "baarah", "bara", "baara"],
  ["terah", "tera", "tehra"],
  ["chaudah", "chauda", "chodah", "chaudha"],
  ["pandrah", "pandra", "pandhrah", "pandhra"],
  ["solah", "sola"],
  ["satrah", "satra", "sattrah"],
  ["atharah", "athara", "attharah", "athaarah"],
  ["unnis", "unees", "unnees", "unis"],
  ["bees", "bis"],
  ["ikkis", "ikkees"],
  ["bais", "baees", "baais", "baaees"],
  ["teis", "teyis", "tayees", "teees"],
  ["chaubis", "chobis", "chaubees"],
  ["pachchis", "pachis", "pachees", "pacchis"],
  ["chhabbis", "chabbis", "chhabbees"],
  ["sattais", "sataees", "sattaees"],
  ["atthais", "athais", "atthaees"],
  ["untis", "unatis", "untees"],
  ["tees", "tis"],
  ["ikattis", "iktis", "ikatees"],
  ["battis", "battees"],
  ["taintis", "tetis", "taintees"],
  ["chauntis", "chontis", "chauntees"],
  ["paintis", "pentis", "paintees"],
  ["chhattis", "chattis", "chhattees"],
  ["saintis", "sentis", "saintees"],
  ["adtis", "artis", "adtees", "artees"],
  ["untalis", "untaalis", "untaalees"],
  ["chalis", "chaalis", "chaalees"],
  ["iktalis", "iktaalis", "iktaalees"],
  ["bayalis", "byalis", "bayaalis", "bayaalees"],
  ["taintalis", "tetalis", "taintaalis", "taintaalees"],
  ["chavalis", "chauvalis", "chavaalis", "chavaalees"],
  ["paintalis", "pentalis", "paintaalis", "paintaalees"],
  ["chhiyalis", "chiyalis", "chhiyaalis", "chhiyaalees"],
  ["saintalis", "sentalis", "saintaalis", "saintaalees"],
  ["adtalis", "artalis", "adtaalis", "adtaalees"],
  ["unchas", "unchaas"],
  ["pachas", "pachaas", "pachaass"],
  ["ikyavan", "ikyaavan", "ikkyavan"],
  ["bavan", "baavan"],
  ["tirpan", "tirepan", "tirepann"],
  ["chauvan", "chovan", "chauvann"],
  ["pachpan", "pachapan"],
  ["chhappan", "chappan"],
  ["sattavan", "sattaavan"],
  ["atthavan", "atthaavan"],
  ["unsath", "unsaath"],
  ["saath", "sath"],
  ["iksath", "iksaath"],
  ["basath", "baasath"],
  ["tirsath", "tiresath"],
  ["chausath", "chausat", "chaunsath"],
  ["painsath", "pensath"],
  ["chhiyasath", "chhiyaasath"],
  ["sadsath", "sarsath"],
  ["adsath", "arsath"],
  ["unhattar", "unahattar"],
  ["sattar"],
  ["ikhattar", "ikahattar"],
  ["bahattar"],
  ["tihattar"],
  ["chauhattar"],
  ["pachattar", "pachhattar"],
  ["chhihattar", "chhiyattar"],
  ["sathattar", "satattar"],
  ["athattar", "atthattar"],
  ["unasi", "unnasi", "unyasi"],
  ["assi", "asi"],
  ["ikyasi", "ikyaasi"],
  ["bayasi", "bayaasi"],
  ["tirasi", "tiraasi"],
  ["chaurasi", "chauraasi"],
  ["pachasi", "pachaasi"],
  ["chhiyasi", "chhiyaasi"],
  ["sattasi", "sattaasi"],
  ["athasi", "atthaasi"],
  ["navasi", "nawasi", "navaasi"],
  ["nabbe", "nabe", "nabbey"],
  ["ikyanve", "ikyaanve"],
  ["banve", "baanve"],
  ["tiranve", "tiraanve"],
  ["chauranve", "chauraanve"],
  ["pachanve", "pachaanve"],
  ["chhiyanve", "chhiyaanve"],
  ["sattanve", "sattaanve"],
  ["atthanve", "atthaanve"],
  ["ninyanve", "ninnyanve", "ninyaanve"],
];

// Devanagari spellings of the most common numbers (others transliterate).
const DEVANAGARI_EXTRA: [string, number][] = [
  ["एक", 1],
  ["दो", 2],
  ["तीन", 3],
  ["चार", 4],
  ["पाँच", 5],
  ["पांच", 5],
  ["छह", 6],
  ["छः", 6],
  ["छे", 6],
  ["सात", 7],
  ["आठ", 8],
  ["नौ", 9],
  ["दस", 10],
  ["ग्यारह", 11],
  ["बारह", 12],
  ["पंद्रह", 15],
  ["बीस", 20],
  ["पच्चीस", 25],
  ["तीस", 30],
  ["चालीस", 40],
  ["पचास", 50],
  ["साठ", 60],
  ["सत्तर", 70],
  ["अस्सी", 80],
  ["नब्बे", 90],
];

const ENGLISH: [string, number][] = [
  ["one", 1],
  ["two", 2],
  ["three", 3],
  ["four", 4],
  ["five", 5],
  ["six", 6],
  ["seven", 7],
  ["eight", 8],
  ["nine", 9],
  ["ten", 10],
  ["eleven", 11],
  ["twelve", 12],
  ["thirteen", 13],
  ["fourteen", 14],
  ["fifteen", 15],
  ["sixteen", 16],
  ["seventeen", 17],
  ["eighteen", 18],
  ["nineteen", 19],
  ["twenty", 20],
  ["thirty", 30],
  ["forty", 40],
  ["fourty", 40],
  ["fifty", 50],
  ["sixty", 60],
  ["seventy", 70],
  ["eighty", 80],
  ["ninety", 90],
];

const MULTIPLIERS: [string[], number][] = [
  [["sau", "so", "sao", "saw", "hundred", "सौ", "शौ"], 100],
  [
    ["hazaar", "hazar", "hajar", "hajaar", "hazzar", "hazaaar", "thousand", "k", "हज़ार", "हजार"],
    1000,
  ],
  [["lakh", "laakh", "lac", "lakhs", "lacs", "laakh", "लाख"], 100_000],
  [["crore", "karod", "karor", "crores", "करोड़", "करोड"], 10_000_000],
];

// Standalone fractional values and modifiers.
const FRACTION_VALUES: [string[], number][] = [
  [["dedh", "derh", "dedha", "derha", "डेढ़", "डेढ"], 1.5],
  [["dhai", "dhaai", "adhai", "adhaai", "dhaayi", "dhaee", "ढाई", "अढ़ाई"], 2.5],
  [["aadha", "adha", "aadhe", "adhe", "आधा", "आधे"], 0.5],
];
const MODIFIERS: [string[], number][] = [
  [["sava", "savaa", "sawa", "sawaa", "सवा"], 0.25],
  [["saade", "sade", "saadhe", "sadhe", "saarhe", "sarhe", "साढ़े", "साढे"], 0.5],
  [["paune", "pone", "paone", "पौने"], -0.25],
];

const norm = (s: string) => looseForm(toLatin(s.normalize("NFC")).toLowerCase());

const WORDS = new Map<string, number>();
HINDI_1_TO_99.forEach((vs, n) => vs.forEach((v) => WORDS.set(norm(v), n)));
DEVANAGARI_EXTRA.forEach(([v, n]) => WORDS.set(norm(v), n));
ENGLISH.forEach(([v, n]) => WORDS.set(norm(v), n));
// Second lookup ignoring "h" ("pachahattar" ~ "pachattar"); only used when
// it is unambiguous (e.g. not for saat/saath).
const noH = (s: string) => looseForm(s.replace(/h/g, ""));
const WORDS_NO_H = new Map<string, number | null>();
for (const [w, n] of WORDS) {
  const k = noH(w);
  WORDS_NO_H.set(k, WORDS_NO_H.has(k) && WORDS_NO_H.get(k) !== n ? null : n);
}
const MULT = new Map<string, number>();
MULTIPLIERS.forEach(([vs, n]) => vs.forEach((v) => MULT.set(norm(v), n)));
const FRAC = new Map<string, number>();
FRACTION_VALUES.forEach(([vs, n]) => vs.forEach((v) => FRAC.set(norm(v), n)));
const MOD = new Map<string, number>();
MODIFIERS.forEach(([vs, n]) => vs.forEach((v) => MOD.set(norm(v), n)));

// "do" (2) is also a common verb ("de do", "likh do"); "so" (100) and "sat"
// are ambiguous too. Such words only count as numbers next to another number
// part or a currency word (decided by the caller via `strongOnly`).
const WEAK = new Set(
  ["do", "so", "sat", "ek", "char", "das", "nau", "tin", "ik", "nav", "dus", "sath", "saath"].map(
    norm,
  ),
);

export type NumberPartKind = "digits" | "word" | "multiplier" | "fraction" | "modifier";

export function numberPart(t: Token): { kind: NumberPartKind; value: number } | null {
  const l = t.loose;
  if (/^\d+(\.\d+)?$/.test(t.raw)) return { kind: "digits", value: Number(t.raw) };
  if (WORDS.has(l)) return { kind: "word", value: WORDS.get(l)! };
  const nh = WORDS_NO_H.get(noH(l));
  if (nh !== undefined && nh !== null && l.length >= 7) return { kind: "word", value: nh };
  if (MULT.has(l)) return { kind: "multiplier", value: MULT.get(l)! };
  if (FRAC.has(l)) return { kind: "fraction", value: FRAC.get(l)! };
  if (MOD.has(l)) return { kind: "modifier", value: MOD.get(l)! };
  // English hyphenated tens, e.g. "twenty-five"
  const m = /^([a-z]+)-([a-z]+)$/.exec(l);
  if (m && WORDS.has(m[1]!) && WORDS.has(m[2]!)) {
    return { kind: "word", value: WORDS.get(m[1]!)! + WORDS.get(m[2]!)! };
  }
  return null;
}

export const isWeakNumberWord = (t: Token) => WEAK.has(t.loose);

export interface NumberPhrase {
  /** Value in rupees (may have a fractional part, e.g. 99.5). */
  rupees: number;
  /** Value in integer paise. */
  paise: number;
  start: number; // first token index
  end: number; // last token index (inclusive)
  text: string; // raw text of the phrase
}

/**
 * Find all number phrases in a token list. A phrase is a maximal run of
 * number parts that forms one valid value; two bare numbers next to each
 * other ("500 600") are separate phrases.
 */
export function findNumberPhrases(tokens: Token[]): NumberPhrase[] {
  const out: NumberPhrase[] = [];
  let i = 0;
  while (i < tokens.length) {
    const p = parseAt(tokens, i);
    if (p) {
      out.push(p);
      i = p.end + 1;
    } else {
      i++;
    }
  }
  return out;
}

function parseAt(tokens: Token[], start: number): NumberPhrase | null {
  let total = 0;
  let current: number | null = null; // value of the group being built
  let currentHasMultiplier = false;
  let modifier: number | null = null;
  let end = -1;
  let parts = 0;
  let onlyWeak = true;

  for (let i = start; i < tokens.length; i++) {
    const t = tokens[i]!;
    const part = numberPart(t);
    if (!part) break;
    if (part.kind === "digits" && t.raw.replace(".", "").length > 9) break; // phone numbers etc.

    if (part.kind === "digits" || part.kind === "word") {
      let v = part.value;
      if (modifier !== null) {
        v += modifier;
        modifier = null;
      }
      if (current === null) {
        current = v;
        currentHasMultiplier = false;
      } else if (currentHasMultiplier && v < 100) {
        // "paanch sau pachas" = 550
        current += v;
        currentHasMultiplier = false;
      } else if (total > 0 && current === null) {
        current = v;
      } else {
        break; // two bare numbers: stop here
      }
    } else if (part.kind === "fraction") {
      if (current !== null || modifier !== null) break;
      current = part.value;
      currentHasMultiplier = false;
    } else if (part.kind === "modifier") {
      if (current !== null || modifier !== null) break;
      modifier = part.value;
      end = i;
      continue; // a modifier alone is not a number yet
    } else {
      // multiplier
      if (modifier !== null) {
        // "sava sau" = 125, "paune sau" = 75
        current = 1 + modifier;
        modifier = null;
      }
      if (current === null) {
        if (parts === 0 && t.loose === "k") break; // a lone "k" is not a number
        current = 1;
      }
      if (part.value === 100) {
        if (currentHasMultiplier) break;
        current *= 100;
        currentHasMultiplier = true;
      } else {
        total += current * part.value;
        current = null;
        currentHasMultiplier = false;
      }
    }
    if (!isWeakNumberWord(t)) onlyWeak = false;
    parts++;
    end = i;
  }

  if (parts === 0 || modifier !== null) return null;
  const rupees = total + (current ?? 0);
  if (!(rupees > 0)) return null;
  // A single ambiguous word such as "do" or "so" is not treated as a number on its own.
  if (onlyWeak && parts === 1) return null;
  const text = tokens
    .slice(start, end + 1)
    .map((t) => t.raw)
    .join(" ");
  return { rupees, paise: Math.round(rupees * 100), start, end, text };
}

/** Parse a whole string as one amount, e.g. for checking an LLM's amount_text. */
export function parseAmountText(text: string, tokens: Token[]): number | null {
  const phrases = findNumberPhrases(tokens);
  if (phrases.length !== 1) return null;
  const p = phrases[0]!;
  return p.start === 0 && p.end === tokens.length - 1 ? p.paise : null;
}
