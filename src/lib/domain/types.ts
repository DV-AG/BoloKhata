/**
 * Shared domain types and constants. These MUST match the SQL migration
 * (supabase/migrations/*_init.sql). Payload keys are snake_case because the
 * payload is stored as-is in `pending_actions.payload` (jsonb).
 */
import type { Paise } from "./money";

export const ENTRY_KINDS = ["gave", "got", "expense", "reversal"] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];

export const EXPENSE_CATEGORIES = [
  "stock",
  "rent",
  "salary",
  "transport",
  "electricity",
  "food",
  "repairs",
  "other",
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const PAYMENT_MODES = ["cash", "upi", "bank", "other"] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export const INTENTS = [
  "record_gave",
  "record_got",
  "record_expense",
  "reverse_entry",
  "correct_entry",
  "set_due_date",
] as const;
export type Intent = (typeof INTENTS)[number];

export const ACTION_SOURCES = ["voice", "text", "manual"] as const;
export type ActionSource = (typeof ACTION_SOURCES)[number];

export const ACTION_STATUSES = ["pending", "committed", "cancelled", "expired"] as const;
export type ActionStatus = (typeof ACTION_STATUSES)[number];

export const REMINDER_STATES = [
  "dismissed",
  "settled",
  "overdue",
  "due_today",
  "upcoming",
] as const;
export type ReminderState = (typeof REMINDER_STATES)[number];

export const NOTE_MAX_LENGTH = 280;
export const PARTY_NAME_MAX_LENGTH = 80;
export const PARTY_ALIASES_MAX = 10;
/** Entry dates may be up to this many days in the past (inclusive). */
export const ENTRY_DATE_MAX_PAST_DAYS = 366;
/** Due dates may be up to this many days in the future (inclusive). */
export const DUE_DATE_MAX_FUTURE_DAYS = 366;
/** Pending actions expire after this many minutes. */
export const PENDING_ACTION_TTL_MINUTES = 10;

/** ISO calendar date, YYYY-MM-DD, interpreted in IST. */
export type IsoDate = string;

export interface Party {
  id: string;
  name: string;
  phone: string | null;
  notes: string | null;
  archivedAt: string | null;
  createdAt: string;
}

export interface LedgerEntry {
  id: string;
  partyId: string | null;
  kind: EntryKind;
  amountPaise: Paise;
  entryDate: IsoDate;
  category: ExpenseCategory | null;
  note: string | null;
  paymentMode: PaymentMode | null;
  source: ActionSource;
  pendingActionId: string | null;
  reversesEntryId: string | null;
  createdAt: string;
}

/** An entry plus display context (mirrors the SQL view `entry_history`). */
export interface EntryView extends LedgerEntry {
  partyName: string | null;
  reversedByEntryId: string | null;
  /** For reversal rows: the kind / category of the entry being reversed. */
  reversesKind: EntryKind | null;
  reversesCategory: ExpenseCategory | null;
}

export interface PartyBalance {
  partyId: string;
  name: string;
  phone: string | null;
  notes: string | null;
  archivedAt: string | null;
  totalGavePaise: Paise;
  totalGotPaise: Paise;
  /** Positive: the customer owes the user. Negative: advance paid by the customer. */
  balancePaise: Paise;
  lastEntryDate: IsoDate | null;
  entryCount: number;
}

export interface Reminder {
  id: string;
  partyId: string;
  dueDate: IsoDate;
  note: string | null;
  status: "active" | "dismissed";
  whatsappLinkOpenedAt: string | null;
  createdAt: string;
}

export interface ReminderView {
  reminderId: string;
  partyId: string;
  partyName: string;
  partyPhone: string | null;
  dueDate: IsoDate;
  note: string | null;
  status: "active" | "dismissed";
  whatsappLinkOpenedAt: string | null;
  outstandingPaise: Paise;
  state: ReminderState;
}

export interface PendingAction {
  id: string;
  intent: Intent;
  payload: Record<string, unknown>;
  source: ActionSource;
  status: ActionStatus;
  result: CommitResult | null;
  createdAt: string;
  expiresAt: string;
}

export interface CommitResult {
  status: "committed" | "expired";
  action_id: string;
  intent?: Intent;
  entry_id?: string;
  reversal_id?: string;
  reminder_id?: string;
  idempotent_replay?: boolean;
}

// ---- Payload shapes (what create_pending_action accepts) -----------------

export interface EntryBodyPayload {
  amount_paise: number;
  entry_date: IsoDate;
  note?: string | null;
  payment_mode?: PaymentMode | null;
}

export type PartyRef = { party_id: string } | { new_party_name: string };

export type RecordGavePayload = EntryBodyPayload & PartyRef & { due_date?: IsoDate | null };
export type RecordGotPayload = EntryBodyPayload & PartyRef;
export type RecordExpensePayload = EntryBodyPayload & { category: ExpenseCategory };
export interface ReverseEntryPayload {
  entry_id: string;
  reason?: string | null;
}
export interface CorrectEntryPayload {
  entry_id: string;
  reason?: string | null;
  replacement: {
    kind: "gave" | "got" | "expense";
    party_id?: string;
    amount_paise: number;
    entry_date: IsoDate;
    category?: ExpenseCategory | null;
    note?: string | null;
    payment_mode?: PaymentMode | null;
  };
}
export interface SetDueDatePayload {
  party_id: string;
  due_date: IsoDate;
  note?: string | null;
}

export interface ActionInput {
  intent: Intent;
  payload: Record<string, unknown>;
  source: ActionSource;
}
