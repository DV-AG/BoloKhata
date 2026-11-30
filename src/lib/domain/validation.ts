/**
 * TypeScript mirror of the SQL validation in `public._validate_action`.
 *
 * - The server runs `validateAction` WITHOUT a lookup (shape checks only)
 *   before calling `create_pending_action`; Postgres then re-checks
 *   everything, including state (customer exists, entry not reversed...).
 * - The demo ledger engine runs it WITH a lookup, so demo mode enforces the
 *   same rules. Error codes match the SQL `_fail(code, ...)` codes.
 */
import { isIsoDate, addDays } from "./dates";
import { MAX_ENTRY_PAISE, MIN_ENTRY_PAISE } from "./money";
import {
  DUE_DATE_MAX_FUTURE_DAYS,
  ENTRY_DATE_MAX_PAST_DAYS,
  EXPENSE_CATEGORIES,
  INTENTS,
  NOTE_MAX_LENGTH,
  PARTY_NAME_MAX_LENGTH,
  PAYMENT_MODES,
  type Intent,
  type IsoDate,
  type LedgerEntry,
} from "./types";

export const ERROR_CODES = [
  "invalid_amount",
  "invalid_date",
  "invalid_payload",
  "invalid_intent",
  "invalid_user",
  "party_not_found",
  "entry_not_found",
  "not_reversible",
  "already_reversed",
  "action_not_found",
  "action_not_pending",
  "not_authenticated",
  "not_configured",
  "forbidden_origin",
  "rate_limited",
  "server_error",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === "string" && (ERROR_CODES as readonly string[]).includes(value);
}

export class LedgerError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode, message: string) {
    super(`${code}: ${message}`);
    this.name = "LedgerError";
    this.code = code;
  }
}

/** State queries needed for full validation (demo engine). */
export interface LedgerLookup {
  /** The customer exists for this user and is not archived. */
  isActiveParty(id: string): boolean;
  getEntry(id: string): LedgerEntry | undefined;
  isReversed(entryId: string): boolean;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

type Obj = Record<string, unknown>;

function fail(code: ErrorCode, message: string): never {
  throw new LedgerError(code, message);
}

function isObject(v: unknown): v is Obj {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

const has = (p: Obj, key: string) => Object.prototype.hasOwnProperty.call(p, key);
const isNullish = (p: Obj, key: string) => !has(p, key) || p[key] === null;

function assertOnlyKeys(p: unknown, allowed: readonly string[]): asserts p is Obj {
  if (!isObject(p)) fail("invalid_payload", "payload must be a JSON object");
  for (const k of Object.keys(p)) {
    if (!allowed.includes(k)) fail("invalid_payload", `unexpected field: ${k}`);
  }
}

function validateAmount(p: Obj): number {
  const v = p.amount_paise;
  if (typeof v !== "number" || !Number.isFinite(v)) {
    fail("invalid_amount", "amount_paise must be a number");
  }
  if (!Number.isInteger(v) || v < MIN_ENTRY_PAISE || v > MAX_ENTRY_PAISE) {
    fail("invalid_amount", "amount_paise must be an integer between 1 and 1000000000");
  }
  return v;
}

function validateDate(p: Obj, key: string, min: IsoDate, max: IsoDate): IsoDate {
  const v = p[key];
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    fail("invalid_date", `${key} must be YYYY-MM-DD`);
  }
  if (!isIsoDate(v)) fail("invalid_date", `${key} is not a real date`);
  if (v < min || v > max) fail("invalid_date", `${key} is out of the allowed range`);
  return v;
}

function validateOptionalText(p: Obj, key: string, maxLen: number): void {
  if (isNullish(p, key)) return;
  const v = p[key];
  if (typeof v !== "string" || [...v].length > maxLen) {
    fail("invalid_payload", `${key} must be text of at most ${maxLen} characters`);
  }
}

function assertParty(id: unknown, lookup?: LedgerLookup): void {
  if (!isUuid(id)) fail("party_not_found", "customer not found");
  if (lookup && !lookup.isActiveParty(id)) fail("party_not_found", "customer not found");
}

function uuidField(p: Obj, key: string, code: ErrorCode): string {
  const v = p[key];
  if (typeof v !== "string") fail(code, `${key} is required`);
  if (!isUuid(v)) fail(code, `${key} is not a valid id`);
  return v;
}

function validateEntryBody(kind: string, p: Obj, today: IsoDate, lookup?: LedgerLookup): void {
  validateAmount(p);
  validateDate(p, "entry_date", addDays(today, -ENTRY_DATE_MAX_PAST_DAYS), today);
  validateOptionalText(p, "note", NOTE_MAX_LENGTH);

  if (
    !isNullish(p, "payment_mode") &&
    !(PAYMENT_MODES as readonly unknown[]).includes(p.payment_mode)
  ) {
    fail("invalid_payload", "unknown payment_mode");
  }

  const hasParty = typeof p.party_id === "string";
  const hasNew = typeof p.new_party_name === "string";

  if (kind === "gave" || kind === "got") {
    if (hasParty === hasNew) {
      fail("invalid_payload", "exactly one of party_id or new_party_name is required");
    }
    if (hasParty) {
      assertParty(p.party_id, lookup);
    } else {
      const len = [...(p.new_party_name as string).trim()].length;
      if (len < 1 || len > PARTY_NAME_MAX_LENGTH) {
        fail("invalid_payload", "new_party_name must be 1-80 characters");
      }
    }
    if (!isNullish(p, "category")) fail("invalid_payload", "category is only for expenses");
    if (!isNullish(p, "due_date")) {
      if (kind !== "gave") fail("invalid_payload", "due_date is only allowed when giving credit");
      validateDate(p, "due_date", today, addDays(today, DUE_DATE_MAX_FUTURE_DAYS));
    }
  } else if (kind === "expense") {
    if (hasParty || hasNew) fail("invalid_payload", "expenses are not linked to a customer");
    if (
      typeof p.category !== "string" ||
      !(EXPENSE_CATEGORIES as readonly string[]).includes(p.category)
    ) {
      fail("invalid_payload", "a valid expense category is required");
    }
    if (!isNullish(p, "due_date")) {
      fail("invalid_payload", "due_date is only allowed when giving credit");
    }
  } else {
    fail("invalid_payload", "unknown entry kind");
  }
}

function assertReversible(id: string, lookup?: LedgerLookup): void {
  if (!lookup) return;
  const e = lookup.getEntry(id);
  if (!e) fail("entry_not_found", "entry not found");
  if (e.kind === "reversal") fail("not_reversible", "a reversal cannot itself be reversed");
  if (lookup.isReversed(id)) fail("already_reversed", "this entry has already been reversed");
}

/**
 * Validate an intent + payload. Throws LedgerError on the first problem.
 * Without `lookup`, only checks that do not need stored data are performed.
 */
export function validateAction(
  intent: unknown,
  payload: unknown,
  today: IsoDate,
  lookup?: LedgerLookup,
): asserts intent is Intent {
  switch (intent) {
    case "record_gave":
      assertOnlyKeys(payload, [
        "party_id",
        "new_party_name",
        "amount_paise",
        "entry_date",
        "note",
        "payment_mode",
        "due_date",
      ]);
      validateEntryBody("gave", payload, today, lookup);
      return;
    case "record_got":
      assertOnlyKeys(payload, [
        "party_id",
        "new_party_name",
        "amount_paise",
        "entry_date",
        "note",
        "payment_mode",
      ]);
      validateEntryBody("got", payload, today, lookup);
      return;
    case "record_expense":
      assertOnlyKeys(payload, ["amount_paise", "entry_date", "category", "note", "payment_mode"]);
      validateEntryBody("expense", payload, today, lookup);
      return;
    case "reverse_entry": {
      assertOnlyKeys(payload, ["entry_id", "reason"]);
      validateOptionalText(payload, "reason", NOTE_MAX_LENGTH);
      assertReversible(uuidField(payload, "entry_id", "entry_not_found"), lookup);
      return;
    }
    case "correct_entry": {
      assertOnlyKeys(payload, ["entry_id", "reason", "replacement"]);
      validateOptionalText(payload, "reason", NOTE_MAX_LENGTH);
      assertReversible(uuidField(payload, "entry_id", "entry_not_found"), lookup);
      const repl = payload.replacement;
      if (
        !isObject(repl) ||
        typeof repl.kind !== "string" ||
        !["gave", "got", "expense"].includes(repl.kind)
      ) {
        fail("invalid_payload", "replacement.kind must be gave, got or expense");
      }
      assertOnlyKeys(repl, [
        "kind",
        "party_id",
        "amount_paise",
        "entry_date",
        "category",
        "note",
        "payment_mode",
      ]);
      validateEntryBody(repl.kind as string, repl, today, lookup);
      return;
    }
    case "set_due_date":
      assertOnlyKeys(payload, ["party_id", "due_date", "note"]);
      assertParty(uuidField(payload, "party_id", "party_not_found"), lookup);
      validateDate(payload, "due_date", today, addDays(today, DUE_DATE_MAX_FUTURE_DAYS));
      validateOptionalText(payload, "note", NOTE_MAX_LENGTH);
      return;
    default:
      fail("invalid_intent", "unknown intent");
  }
}

export function isIntent(value: unknown): value is Intent {
  return typeof value === "string" && (INTENTS as readonly string[]).includes(value);
}

/** Normalise a customer name for matching (lower-case, single spaces). */
export function normalizePartyName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

const PHONE = /^\+?[0-9]{10,15}$/;

/** Normalise an Indian phone number to digits (with +91 for 10-digit numbers). */
export function normalizePhone(input: string): string | null {
  const digits = input.replace(/[\s\-()]/g, "");
  if (digits === "") return null;
  if (/^[6-9]\d{9}$/.test(digits)) return `+91${digits}`;
  if (/^0[6-9]\d{9}$/.test(digits)) return `+91${digits.slice(1)}`;
  if (/^91[6-9]\d{9}$/.test(digits)) return `+${digits}`;
  return PHONE.test(digits) ? digits : null;
}

/** Display form of a stored phone number: +91 98765 43210. */
export function formatPhone(phone: string): string {
  const m = /^\+91([6-9]\d{4})(\d{5})$/.exec(phone);
  return m ? `+91 ${m[1]} ${m[2]}` : phone;
}

export interface PartyInput {
  name: string;
  phone?: string | null;
  notes?: string | null;
}

/** Validate and normalise customer details. Throws LedgerError("invalid_payload"). */
export function validatePartyInput(input: unknown): {
  name: string;
  nameNormalized: string;
  phone: string | null;
  notes: string | null;
} {
  if (!isObject(input)) fail("invalid_payload", "customer details are required");
  const name = typeof input.name === "string" ? input.name.trim().replace(/\s+/g, " ") : "";
  if ([...name].length < 1 || [...name].length > PARTY_NAME_MAX_LENGTH) {
    fail("invalid_payload", "name must be 1-80 characters");
  }
  let phone: string | null = null;
  if (typeof input.phone === "string" && input.phone.trim() !== "") {
    phone = normalizePhone(input.phone);
    if (!phone) fail("invalid_payload", "phone number is not valid");
  } else if (input.phone !== undefined && input.phone !== null && input.phone !== "") {
    fail("invalid_payload", "phone number is not valid");
  }
  let notes: string | null = null;
  if (typeof input.notes === "string" && input.notes.trim() !== "") {
    notes = input.notes.trim();
    if ([...notes].length > NOTE_MAX_LENGTH) fail("invalid_payload", "notes are too long");
  }
  return { name, nameNormalized: normalizePartyName(name), phone, notes };
}
