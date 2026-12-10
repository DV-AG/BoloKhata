/**
 * Demo data persistence in the visitor's own browser (localStorage).
 * Loaded data is validated; anything unexpected is discarded and re-seeded.
 * Storage access may throw (private mode, blocked storage): we then keep the
 * data in memory only.
 */
import { z } from "zod";
import type { LedgerState } from "@/lib/domain/ledger-engine";
import {
  ACTION_SOURCES,
  ACTION_STATUSES,
  ENTRY_KINDS,
  EXPENSE_CATEGORIES,
  INTENTS,
  PAYMENT_MODES,
} from "@/lib/domain/types";

export const DEMO_STORAGE_KEY = "bolokhata.demo.v1";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const stateSchema = z.object({
  version: z.literal(1),
  seededOn: isoDate,
  state: z.object({
    version: z.literal(1),
    parties: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        phone: z.string().nullable(),
        notes: z.string().nullable(),
        archivedAt: z.string().nullable(),
        createdAt: z.string(),
      }),
    ),
    entries: z.array(
      z.object({
        id: z.string(),
        partyId: z.string().nullable(),
        kind: z.enum(ENTRY_KINDS),
        amountPaise: z.number().int().min(1).max(1_000_000_000),
        entryDate: isoDate,
        category: z.enum(EXPENSE_CATEGORIES).nullable(),
        note: z.string().nullable(),
        paymentMode: z.enum(PAYMENT_MODES).nullable(),
        source: z.enum(ACTION_SOURCES),
        pendingActionId: z.string().nullable(),
        reversesEntryId: z.string().nullable(),
        createdAt: z.string(),
      }),
    ),
    reminders: z.array(
      z.object({
        id: z.string(),
        partyId: z.string(),
        dueDate: isoDate,
        note: z.string().nullable(),
        status: z.enum(["active", "dismissed"]),
        whatsappLinkOpenedAt: z.string().nullable(),
        createdAt: z.string(),
      }),
    ),
    pendingActions: z.array(
      z.object({
        id: z.string(),
        intent: z.enum(INTENTS),
        payload: z.record(z.string(), z.unknown()),
        source: z.enum(ACTION_SOURCES),
        status: z.enum(ACTION_STATUSES),
        result: z.record(z.string(), z.unknown()).nullable(),
        createdAt: z.string(),
        expiresAt: z.string(),
      }),
    ),
  }),
});

/** Schema of a whole ledger state (also used by the BoloKhata agent skill). */
export const ledgerStateSchema = stateSchema.shape.state;

export interface StoredDemo {
  version: 1;
  seededOn: string;
  state: LedgerState;
}

export function loadDemo(storage: Pick<Storage, "getItem"> | null): StoredDemo | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(DEMO_STORAGE_KEY);
    if (!raw) return null;
    const parsed = stateSchema.safeParse(JSON.parse(raw));
    return parsed.success ? (parsed.data as unknown as StoredDemo) : null;
  } catch {
    return null;
  }
}

export function saveDemo(storage: Pick<Storage, "setItem"> | null, data: StoredDemo): void {
  if (!storage) return;
  try {
    storage.setItem(DEMO_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Storage full or blocked: keep working in memory.
  }
}

export function clearDemo(storage: Pick<Storage, "removeItem"> | null): void {
  try {
    storage?.removeItem(DEMO_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function browserStorage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}
