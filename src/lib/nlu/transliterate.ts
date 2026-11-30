/**
 * Lossy Devanagari -> Latin transliteration for MATCHING (not display).
 * Browser speech recognition with `hi-IN` returns Hindi words in Devanagari
 * ("रमेश को पाँच सौ दिए"); the rule-based parser works on Latin keys, so
 * "रमेश" and "Ramesh" can be compared. Implements inherent-vowel handling,
 * matras, virama, nukta, anusvara/chandrabindu and word-final schwa deletion.
 */

const VOWELS: Record<string, string> = {
  अ: "a",
  आ: "aa",
  इ: "i",
  ई: "ee",
  उ: "u",
  ऊ: "oo",
  ऋ: "ri",
  ए: "e",
  ऐ: "ai",
  ओ: "o",
  औ: "au",
  ऑ: "o",
  ऍ: "e",
};
const MATRAS: Record<string, string> = {
  "ा": "aa",
  "ि": "i",
  "ी": "ee",
  "ु": "u",
  "ू": "oo",
  "ृ": "ri",
  "े": "e",
  "ै": "ai",
  "ो": "o",
  "ौ": "au",
  "ॉ": "o",
  "ॅ": "e",
};
const CONSONANTS: Record<string, string> = {
  क: "k",
  ख: "kh",
  ग: "g",
  घ: "gh",
  ङ: "n",
  च: "ch",
  छ: "chh",
  ज: "j",
  झ: "jh",
  ञ: "n",
  ट: "t",
  ठ: "th",
  ड: "d",
  ढ: "dh",
  ण: "n",
  त: "t",
  थ: "th",
  द: "d",
  ध: "dh",
  न: "n",
  प: "p",
  फ: "ph",
  ब: "b",
  भ: "bh",
  म: "m",
  य: "y",
  र: "r",
  ल: "l",
  व: "v",
  श: "sh",
  ष: "sh",
  स: "s",
  ह: "h",
  ळ: "l",
  // precomposed nukta forms
  क़: "k",
  ख़: "kh",
  ग़: "g",
  ज़: "z",
  ड़: "r",
  ढ़: "rh",
  फ़: "f",
  य़: "y",
};
const NUKTA_FORMS: Record<string, string> = {
  k: "k",
  kh: "kh",
  g: "g",
  j: "z",
  d: "r",
  dh: "rh",
  ph: "f",
  y: "y",
};
const VIRAMA = "्";
const NUKTA = "़";
const NASAL = new Set(["ं", "ँ"]);
const VISARGA = "ः";
const DIGITS = "०१२३४५६७८९";

const isDevanagari = (ch: string) => ch >= "ऀ" && ch <= "ॿ";

export function hasDevanagari(text: string): boolean {
  for (const ch of text) if (isDevanagari(ch)) return true;
  return false;
}

interface Unit {
  c: string; // consonant (may be "")
  v: string; // vowel ("" = none)
  inherent: boolean; // v is the inherent "a"
  tail: string; // anusvara / visarga etc.
}

/**
 * Transliterate one Devanagari word (no spaces), applying Hindi schwa
 * deletion: the inherent "a" is dropped word-finally and in the V C _ C V
 * context ("इरफ़ान" -> "irfaan", "परसों" -> "parson", "रमेश" -> "ramesh").
 */
function word(w: string): string {
  const chars = [...w.normalize("NFC")];
  const units: Unit[] = [];
  let prefix = "";

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]!;
    const last = units[units.length - 1];
    if (CONSONANTS[ch] !== undefined) {
      let c = CONSONANTS[ch]!;
      if (chars[i + 1] === NUKTA) {
        c = NUKTA_FORMS[c] ?? c;
        i++;
      }
      units.push({ c: prefix + c, v: "a", inherent: true, tail: "" });
      prefix = "";
    } else if (MATRAS[ch] !== undefined && last) {
      last.v = MATRAS[ch]!;
      last.inherent = false;
    } else if (ch === VIRAMA && last) {
      last.v = "";
      last.inherent = false;
    } else if (VOWELS[ch] !== undefined) {
      units.push({ c: prefix, v: VOWELS[ch]!, inherent: false, tail: "" });
      prefix = "";
    } else if ((NASAL.has(ch) || ch === VISARGA) && last) {
      last.tail += NASAL.has(ch) ? "n" : "h";
    } else if (ch === NUKTA) {
      // stray nukta: ignore
    } else {
      const d = DIGITS.indexOf(ch);
      prefix += d >= 0 ? String(d) : ch === "।" ? "." : ch;
    }
  }

  // Medial schwa deletion, right to left.
  for (let i = units.length - 2; i >= 1; i--) {
    const u = units[i]!;
    const prev = units[i - 1]!;
    const next = units[i + 1]!;
    if (u.inherent && !u.tail && prev.v !== "" && next.c !== "" && next.v !== "") {
      u.v = "";
      u.inherent = false;
    }
  }
  // Word-final schwa ("राम" -> "raam", but "क" -> "ka").
  const lastUnit = units[units.length - 1];
  if (lastUnit && lastUnit.inherent && !lastUnit.tail && units.length > 1) lastUnit.v = "";

  return units.map((u) => u.c + u.v + u.tail).join("") + prefix;
}

/** Transliterate any text; non-Devanagari characters pass through unchanged. */
export function toLatin(text: string): string {
  if (!hasDevanagari(text)) return text;
  return text.replace(/[ऀ-ॿ]+/g, (w) => word(w));
}
