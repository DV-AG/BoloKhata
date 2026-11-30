/**
 * Match a spoken customer mention against existing customers.
 * Works across scripts ("रमेश" ~ "Ramesh Kumar") and ignores honorifics
 * ("Gupta ji" ~ "Gupta Hardware" is NOT a match, but "Gupta ji" ~ "Gupta" is).
 */
import type { PartyBalance } from "@/lib/domain/types";
import { HONORIFICS } from "./lexicon";
import { similarity, tokenize } from "./text";

export type PartyResolution =
  | { type: "match"; party: PartyBalance }
  | { type: "ambiguous"; candidates: PartyBalance[] }
  | { type: "new"; name: string };

const SURE = 0.82;
const MAYBE = 0.6;

function nameKeys(name: string): string[] {
  return tokenize(name)
    .filter((t) => !HONORIFICS.has(t.key))
    .map((t) => t.key)
    .filter(Boolean);
}

export function scoreName(mention: string, partyName: string): number {
  const m = nameKeys(mention);
  const p = nameKeys(partyName);
  if (m.length === 0 || p.length === 0) return 0;
  const mFull = m.join("");
  const pFull = p.join("");
  if (mFull === pFull) return 1;
  let best = similarity(mFull, pFull);
  // Every spoken token should match some token of the stored name.
  const perToken =
    m.reduce(
      (sum, mk) => sum + Math.max(...p.map((pk) => (mk === pk ? 1 : similarity(mk, pk)))),
      0,
    ) / m.length;
  // A first-name-only mention ("Ramesh" for "Ramesh Kumar") is slightly less certain.
  const coverage = m.length < p.length ? 0.97 : 1;
  best = Math.max(best, perToken * coverage);
  return best;
}

/** Display form for a new customer's name: tidy spacing, capitalise Latin words. */
export function tidyName(mention: string): string {
  return mention
    .trim()
    .replace(/\s+/g, " ")
    .split(" ")
    .map((w) => (/^[a-z]/.test(w) ? w[0]!.toUpperCase() + w.slice(1) : w))
    .join(" ");
}

export function resolveParty(mention: string, parties: PartyBalance[]): PartyResolution {
  const live = parties.filter((p) => p.archivedAt === null);
  const scored = live
    .map((party) => ({ party, score: scoreName(mention, party.name) }))
    .sort((a, b) => b.score - a.score);
  const top = scored[0];
  if (!top || top.score < MAYBE) return { type: "new", name: tidyName(mention) };
  const close = scored.filter((s) => s.score >= Math.max(MAYBE, top.score - 0.08));
  if (top.score >= SURE && close.length === 1) return { type: "match", party: top.party };
  return { type: "ambiguous", candidates: close.slice(0, 4).map((s) => s.party) };
}
