/**
 * Tokenisation and tolerant matching keys for Hindi / English / Hinglish.
 */
import { toLatin } from "./transliterate";

export interface Token {
  /** Text exactly as in the (normalised) transcript, for display. */
  raw: string;
  /** Lower-case Latin form (Devanagari transliterated). */
  latin: string;
  /** Vowel-normalised form: keeps consonant detail (used for numbers). */
  loose: string;
  /** Aggressive phonetic key (used for keywords and names). */
  key: string;
  /** Token index. */
  i: number;
}

/** Collapse common vowel spellings: aa->a, ee/ii->i, oo/uu->u. */
export function looseForm(latin: string): string {
  return latin
    .toLowerCase()
    .replace(/aa+/g, "a")
    .replace(/(ee|ii)+/g, "i")
    .replace(/(oo|uu)+/g, "u");
}

/**
 * Phonetic key: tolerant to Hinglish spelling and transliteration variants.
 * "udhaar" / "udhar" / "उधार" -> "udar"; "hazaar" / "hajar" -> "hajar".
 */
export function phoneticKey(latin: string): string {
  let s = latin.toLowerCase().replace(/[^a-z0-9]/g, "");
  s = s
    .replace(/chh/g, "c")
    .replace(/ch/g, "c")
    .replace(/sh/g, "s")
    .replace(/kh/g, "k")
    .replace(/gh/g, "g")
    .replace(/jh/g, "j")
    .replace(/th/g, "t")
    .replace(/dh/g, "d")
    .replace(/rh/g, "r")
    .replace(/ph/g, "f")
    .replace(/bh/g, "b")
    .replace(/q/g, "k")
    .replace(/z/g, "j")
    .replace(/w/g, "v")
    .replace(/x/g, "ks")
    .replace(/(ee|ii)/g, "i")
    .replace(/(oo|uu)/g, "u")
    .replace(/aa/g, "a")
    .replace(/([aeiou])y([aeiou])/g, "$1$2")
    .replace(/(au|ou)/g, "o")
    .replace(/ai/g, "e")
    .replace(/([a-z])\1+/g, "$1");
  return s;
}

/** Light clean-up of a transcript before tokenising. */
export function normalizeTranscript(text: string): string {
  return (
    text
      .normalize("NFC")
      // Devanagari digits -> ASCII
      .replace(/[०-९]/g, (d) => String("०१२३४५६७८९".indexOf(d)))
      // 2,50,000 -> 250000 (commas inside numbers)
      .replace(/(\d),(?=\d)/g, "$1")
      // ₹500 / Rs500 / 500rs -> separate tokens
      .replace(/₹\s*/g, "₹ ")
      .replace(/\b(rs|inr)\.?\s*(?=\d)/gi, "$1 ")
      .replace(/(\d)(rs|rupees?|rupaye|k)\b/gi, "$1 $2")
      .replace(/'s\b/gi, "")
      .replace(/[?!,;:।"“”()]/g, " ")
      .replace(/\.(?!\d)/g, " ")
      .replace(/\s+/g, " ")
      .trim()
  );
}

export function tokenize(text: string): Token[] {
  const norm = normalizeTranscript(text);
  if (!norm) return [];
  return norm.split(" ").map((raw, i) => {
    const latin = toLatin(raw).toLowerCase();
    return { raw, latin, loose: looseForm(latin), key: phoneticKey(latin), i };
  });
}

/** Build a key set from spelling variants (any script). */
export function keySet(...variants: string[]): Set<string> {
  return new Set(variants.map((v) => phoneticKey(toLatin(v))));
}

/** Sørensen–Dice similarity on character bigrams (0..1). */
export function similarity(a: string, b: string): number {
  if (a === b) return a.length > 0 ? 1 : 0;
  if (a.length < 2 || b.length < 2) return 0;
  const grams = (s: string) => {
    const m = new Map<string, number>();
    for (let i = 0; i < s.length - 1; i++) {
      const g = s.slice(i, i + 2);
      m.set(g, (m.get(g) ?? 0) + 1);
    }
    return m;
  };
  const ga = grams(a);
  const gb = grams(b);
  let overlap = 0;
  for (const [g, n] of ga) overlap += Math.min(n, gb.get(g) ?? 0);
  return (2 * overlap) / (a.length - 1 + (b.length - 1));
}
