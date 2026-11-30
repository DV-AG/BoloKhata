/**
 * Money primitives. ALL amounts in BoloKhata are integer paise (₹1 = 100 paise).
 * Never use floating-point rupees for storage or arithmetic.
 *
 * The limits here MUST match the CHECK constraints in
 * supabase/migrations/*_init.sql (ledger_entries.amount_paise).
 */

declare const PaiseBrand: unique symbol;
/** An integer number of paise. Construct with `toPaise` or `parseRupeeString`. */
export type Paise = number & { readonly [PaiseBrand]: true };

/** Smallest allowed entry: ₹0.01 */
export const MIN_ENTRY_PAISE = 1 as Paise;
/** Largest allowed single entry: ₹1,00,00,000 (one crore). */
export const MAX_ENTRY_PAISE = 1_000_000_000 as Paise;

export class MoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MoneyError";
  }
}

/** Validate that a value is a safe integer and brand it as Paise. */
export function toPaise(value: number): Paise {
  if (!Number.isSafeInteger(value)) {
    throw new MoneyError(`Paise must be a safe integer, got ${value}`);
  }
  return value as Paise;
}

/** True when `value` is a valid amount for a single ledger entry. */
export function isValidEntryAmount(value: number): value is Paise {
  return Number.isSafeInteger(value) && value >= MIN_ENTRY_PAISE && value <= MAX_ENTRY_PAISE;
}

export function addPaise(a: Paise, b: Paise): Paise {
  return toPaise(a + b);
}

export function subtractPaise(a: Paise, b: Paise): Paise {
  return toPaise(a - b);
}

export function sumPaise(values: readonly Paise[]): Paise {
  return values.reduce<Paise>((acc, v) => addPaise(acc, v), 0 as Paise);
}

const RUPEE_STRING = /^(\d+)(?:\.(\d{1,2}))?$/;

/**
 * Parse a plain rupee amount written with digits, e.g. "2500", "2,50,000",
 * "₹ 1,250.50", "Rs. 99.5". Uses integer string arithmetic (no floats).
 * Word forms ("dhai hazaar") are handled by the number parser in Phase 2.
 * Returns null if the string is not a valid non-negative rupee amount.
 */
export function parseRupeeString(input: string): Paise | null {
  const cleaned = input
    .trim()
    .replace(/^(₹|rs\.?|inr)\s*/i, "")
    .replace(/[,\s]/g, "");
  const match = RUPEE_STRING.exec(cleaned);
  if (!match) return null;
  const [, whole, fraction = ""] = match;
  const paiseStr = whole + fraction.padEnd(2, "0");
  const value = Number(paiseStr.replace(/^0+(?=\d)/, ""));
  return Number.isSafeInteger(value) ? (value as Paise) : null;
}

/** Group an integer digit string the Indian way: 12,34,56,789 */
function groupIndian(digits: string): string {
  if (digits.length <= 3) return digits;
  const last3 = digits.slice(-3);
  const rest = digits.slice(0, -3);
  return rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," + last3;
}

export interface FormatOptions {
  /** "auto" shows paise only when non-zero (default); "always" / "never" force it. */
  paise?: "auto" | "always" | "never";
  /** Prefix with the ₹ symbol (default true). */
  symbol?: boolean;
}

/**
 * Format paise as Indian rupees, deterministic across browsers and servers.
 * formatINR(25000000) -> "₹2,50,000"; formatINR(125050) -> "₹1,250.50"
 */
export function formatINR(value: Paise, options: FormatOptions = {}): string {
  const { paise = "auto", symbol = true } = options;
  toPaise(value);
  const negative = value < 0;
  const abs = Math.abs(value);
  const rupees = Math.floor(abs / 100);
  const remainder = abs % 100;

  let text = groupIndian(String(rupees));
  const showPaise = paise === "always" || (paise === "auto" && remainder !== 0);
  if (showPaise) {
    text += "." + String(remainder).padStart(2, "0");
  }
  return (negative ? "-" : "") + (symbol ? "₹" : "") + text;
}
