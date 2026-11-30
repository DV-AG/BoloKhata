import "server-only";
/**
 * Zod schemas that validate rows coming back from Supabase and map them to
 * domain types (snake_case -> camelCase, bigint -> Paise).
 */
import { z } from "zod";
import { toPaise } from "@/lib/domain/money";
import {
  ACTION_SOURCES,
  ACTION_STATUSES,
  ENTRY_KINDS,
  EXPENSE_CATEGORIES,
  INTENTS,
  PAYMENT_MODES,
  REMINDER_STATES,
  type EntryView,
  type Party,
  type PartyBalance,
  type PendingAction,
  type ReminderView,
} from "@/lib/domain/types";

const paise = z
  .number()
  .int()
  .transform((n) => toPaise(n));
const count = z.union([z.number(), z.string()]).transform((v) => Number(v));
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const partyRow = z
  .object({
    id: z.string(),
    name: z.string(),
    phone: z.string().nullable(),
    notes: z.string().nullable(),
    archived_at: z.string().nullable(),
    created_at: z.string(),
  })
  .transform((r): Party => ({
    id: r.id,
    name: r.name,
    phone: r.phone,
    notes: r.notes,
    archivedAt: r.archived_at,
    createdAt: r.created_at,
  }));

export const balanceRow = z
  .object({
    party_id: z.string(),
    name: z.string(),
    phone: z.string().nullable(),
    archived_at: z.string().nullable(),
    total_gave_paise: paise,
    total_got_paise: paise,
    balance_paise: paise,
    last_entry_date: isoDate.nullable(),
    entry_count: count,
  })
  .transform((r): PartyBalance => ({
    partyId: r.party_id,
    name: r.name,
    phone: r.phone,
    notes: null,
    archivedAt: r.archived_at,
    totalGavePaise: r.total_gave_paise,
    totalGotPaise: r.total_got_paise,
    balancePaise: r.balance_paise,
    lastEntryDate: r.last_entry_date,
    entryCount: r.entry_count,
  }));

export const entryHistoryRow = z
  .object({
    id: z.string(),
    party_id: z.string().nullable(),
    kind: z.enum(ENTRY_KINDS),
    amount_paise: paise,
    entry_date: isoDate,
    category: z.enum(EXPENSE_CATEGORIES).nullable(),
    note: z.string().nullable(),
    payment_mode: z.enum(PAYMENT_MODES).nullable(),
    source: z.enum(ACTION_SOURCES),
    pending_action_id: z.string().nullable(),
    reverses_entry_id: z.string().nullable(),
    created_at: z.string(),
    party_name: z.string().nullable(),
    reversed_by_entry_id: z.string().nullable(),
    reverses_kind: z.enum(ENTRY_KINDS).nullable(),
    reverses_category: z.enum(EXPENSE_CATEGORIES).nullable(),
  })
  .transform((r): EntryView => ({
    id: r.id,
    partyId: r.party_id,
    kind: r.kind,
    amountPaise: r.amount_paise,
    entryDate: r.entry_date,
    category: r.category,
    note: r.note,
    paymentMode: r.payment_mode,
    source: r.source,
    pendingActionId: r.pending_action_id,
    reversesEntryId: r.reverses_entry_id,
    createdAt: r.created_at,
    partyName: r.party_name,
    reversedByEntryId: r.reversed_by_entry_id,
    reversesKind: r.reverses_kind,
    reversesCategory: r.reverses_category,
  }));

export const reminderRow = z
  .object({
    reminder_id: z.string(),
    party_id: z.string(),
    party_name: z.string(),
    party_phone: z.string().nullable(),
    due_date: isoDate,
    note: z.string().nullable(),
    status: z.enum(["active", "dismissed"]),
    whatsapp_link_opened_at: z.string().nullable(),
    outstanding_paise: paise,
    state: z.enum(REMINDER_STATES),
  })
  .transform((r): ReminderView => ({
    reminderId: r.reminder_id,
    partyId: r.party_id,
    partyName: r.party_name,
    partyPhone: r.party_phone,
    dueDate: r.due_date,
    note: r.note,
    status: r.status,
    whatsappLinkOpenedAt: r.whatsapp_link_opened_at,
    outstandingPaise: r.outstanding_paise,
    state: r.state,
  }));

export const commitResultSchema = z.object({
  status: z.enum(["committed", "expired"]),
  action_id: z.string(),
  intent: z.enum(INTENTS).optional(),
  entry_id: z.string().optional(),
  reversal_id: z.string().optional(),
  reminder_id: z.string().optional(),
  idempotent_replay: z.boolean().optional(),
});

export const pendingActionRow = z
  .object({
    id: z.string(),
    intent: z.enum(INTENTS),
    payload: z.record(z.string(), z.unknown()),
    source: z.enum(ACTION_SOURCES),
    status: z.enum(ACTION_STATUSES),
    result: commitResultSchema.nullable(),
    created_at: z.string(),
    expires_at: z.string(),
  })
  .transform((r): PendingAction => ({
    id: r.id,
    intent: r.intent,
    payload: r.payload,
    source: r.source,
    status: r.status,
    result: r.result ?? null,
    createdAt: r.created_at,
    expiresAt: r.expires_at,
  }));

export function parseRows<T>(schema: z.ZodType<T>, rows: unknown): T[] {
  return z.array(schema).parse(rows ?? []);
}
