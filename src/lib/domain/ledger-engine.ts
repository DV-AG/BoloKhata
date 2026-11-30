/**
 * In-memory ledger engine: the TypeScript twin of the SQL write path.
 * Used by DEMO MODE (data in the visitor's browser). In real mode, Postgres
 * enforces these rules; `tests/unit/ledger-engine.test.ts` replays the SQL
 * integrity scenarios against this engine to keep the two in step.
 *
 * All operations are pure: they take a state and return a NEW state. A
 * failing operation throws and leaves the input state untouched, which gives
 * the same all-or-nothing behaviour as a database transaction.
 */
import { toPaise } from "./money";
import {
  PENDING_ACTION_TTL_MINUTES,
  type ActionInput,
  type CommitResult,
  type EntryKind,
  type EntryView,
  type IsoDate,
  type LedgerEntry,
  type Party,
  type PartyBalance,
  type PendingAction,
  type Reminder,
  type ReminderView,
  type ExpenseCategory,
  type PaymentMode,
} from "./types";
import {
  LedgerError,
  validateAction,
  validatePartyInput,
  type LedgerLookup,
  type PartyInput,
} from "./validation";

export interface LedgerState {
  version: 1;
  parties: Party[];
  entries: LedgerEntry[];
  reminders: Reminder[];
  pendingActions: PendingAction[];
}

export interface EngineEnv {
  now: Date;
  today: IsoDate;
  newId: () => string;
}

export function emptyLedgerState(): LedgerState {
  return { version: 1, parties: [], entries: [], reminders: [], pendingActions: [] };
}

function lookupFor(state: LedgerState): LedgerLookup {
  return {
    isActiveParty: (id) => state.parties.some((p) => p.id === id && p.archivedAt === null),
    getEntry: (id) => state.entries.find((e) => e.id === id),
    isReversed: (id) => state.entries.some((e) => e.reversesEntryId === id),
  };
}

// ---------------------------------------------------------------- parties

export function createParty(
  state: LedgerState,
  input: PartyInput,
  env: EngineEnv,
): { state: LedgerState; party: Party } {
  const v = validatePartyInput(input);
  const party: Party = {
    id: env.newId(),
    name: v.name,
    phone: v.phone,
    notes: v.notes,
    archivedAt: null,
    createdAt: env.now.toISOString(),
  };
  return { state: { ...state, parties: [...state.parties, party] }, party };
}

export function updateParty(
  state: LedgerState,
  id: string,
  input: PartyInput & { archived?: boolean },
  env: EngineEnv,
): { state: LedgerState; party: Party } {
  const existing = state.parties.find((p) => p.id === id);
  if (!existing) throw new LedgerError("party_not_found", "customer not found");
  const v = validatePartyInput(input);
  const party: Party = {
    ...existing,
    name: v.name,
    phone: v.phone,
    notes: v.notes,
    archivedAt:
      input.archived === undefined
        ? existing.archivedAt
        : input.archived
          ? (existing.archivedAt ?? env.now.toISOString())
          : null,
  };
  return {
    state: { ...state, parties: state.parties.map((p) => (p.id === id ? party : p)) },
    party,
  };
}

// --------------------------------------------------------- pending actions

export function createPendingAction(
  state: LedgerState,
  input: ActionInput,
  env: EngineEnv,
): { state: LedgerState; action: PendingAction } {
  if (!["voice", "text", "manual"].includes(input.source)) {
    throw new LedgerError("invalid_payload", "unknown source");
  }
  validateAction(input.intent, input.payload, env.today, lookupFor(state));
  const action: PendingAction = {
    id: env.newId(),
    intent: input.intent,
    payload: structuredClone(input.payload),
    source: input.source,
    status: "pending",
    result: null,
    createdAt: env.now.toISOString(),
    expiresAt: new Date(env.now.getTime() + PENDING_ACTION_TTL_MINUTES * 60_000).toISOString(),
  };
  return { state: { ...state, pendingActions: [...state.pendingActions, action] }, action };
}

export function cancelPendingAction(
  state: LedgerState,
  id: string,
): { state: LedgerState; result: { status: "cancelled"; action_id: string } } {
  const a = state.pendingActions.find((x) => x.id === id);
  if (!a) throw new LedgerError("action_not_found", "pending action not found");
  const result = { status: "cancelled" as const, action_id: id };
  if (a.status === "cancelled") return { state, result };
  if (a.status !== "pending")
    throw new LedgerError("action_not_pending", `this action was ${a.status}`);
  return { state: replaceAction(state, { ...a, status: "cancelled" }), result };
}

function replaceAction(state: LedgerState, a: PendingAction): LedgerState {
  return { ...state, pendingActions: state.pendingActions.map((x) => (x.id === a.id ? a : x)) };
}

/** Mutable working copy used inside one commit ("transaction"). */
interface Draft {
  parties: Party[];
  entries: LedgerEntry[];
  reminders: Reminder[];
}

function insertEntry(
  d: Draft,
  kind: "gave" | "got" | "expense",
  p: Record<string, unknown>,
  action: PendingAction,
  env: EngineEnv,
): string {
  let partyId: string | null = null;
  if (kind !== "expense") {
    if (typeof p.new_party_name === "string") {
      const name = p.new_party_name.trim();
      const party: Party = {
        id: env.newId(),
        name,
        phone: null,
        notes: null,
        archivedAt: null,
        createdAt: env.now.toISOString(),
      };
      d.parties.push(party);
      partyId = party.id;
    } else {
      partyId = p.party_id as string;
    }
  }
  const note = typeof p.note === "string" && p.note.trim() !== "" ? p.note.trim() : null;
  const entry: LedgerEntry = {
    id: env.newId(),
    partyId,
    kind,
    amountPaise: toPaise(p.amount_paise as number),
    entryDate: p.entry_date as IsoDate,
    category: kind === "expense" ? (p.category as ExpenseCategory) : null,
    note,
    paymentMode: (p.payment_mode as PaymentMode | null | undefined) ?? null,
    source: action.source,
    pendingActionId: action.id,
    reversesEntryId: null,
    createdAt: env.now.toISOString(),
  };
  d.entries.push(entry);
  if (kind === "gave" && typeof p.due_date === "string" && partyId) {
    setDueDate(d, partyId, p.due_date, null, env);
  }
  return entry.id;
}

function setDueDate(
  d: Draft,
  partyId: string,
  due: IsoDate,
  note: string | null,
  env: EngineEnv,
): string {
  d.reminders = d.reminders.map((r) =>
    r.partyId === partyId && r.status === "active" ? { ...r, status: "dismissed" } : r,
  );
  const reminder: Reminder = {
    id: env.newId(),
    partyId,
    dueDate: due,
    note: note && note.trim() !== "" ? note.trim() : null,
    status: "active",
    whatsappLinkOpenedAt: null,
    createdAt: env.now.toISOString(),
  };
  d.reminders.push(reminder);
  return reminder.id;
}

function insertReversal(
  d: Draft,
  entryId: string,
  reason: unknown,
  action: PendingAction,
  env: EngineEnv,
): string {
  const original = d.entries.find((e) => e.id === entryId);
  if (!original) throw new LedgerError("entry_not_found", "entry not found");
  if (original.kind === "reversal") {
    throw new LedgerError("not_reversible", "a reversal cannot itself be reversed");
  }
  if (d.entries.some((e) => e.reversesEntryId === entryId)) {
    throw new LedgerError("already_reversed", "this entry has already been reversed");
  }
  const entry: LedgerEntry = {
    id: env.newId(),
    partyId: original.partyId,
    kind: "reversal",
    amountPaise: original.amountPaise,
    entryDate: env.today,
    category: null,
    note: typeof reason === "string" && reason.trim() !== "" ? reason.trim() : null,
    paymentMode: null,
    source: action.source,
    pendingActionId: action.id,
    reversesEntryId: original.id,
    createdAt: env.now.toISOString(),
  };
  d.entries.push(entry);
  return entry.id;
}

/** Commit a confirmed pending action. Idempotent; all-or-nothing. */
export function commitPendingAction(
  state: LedgerState,
  id: string,
  env: EngineEnv,
): { state: LedgerState; result: CommitResult } {
  const a = state.pendingActions.find((x) => x.id === id);
  if (!a) throw new LedgerError("action_not_found", "pending action not found");

  if (a.status === "committed" && a.result) {
    return { state, result: { ...a.result, idempotent_replay: true } };
  }
  if (a.status !== "pending")
    throw new LedgerError("action_not_pending", `this action was ${a.status}`);

  if (new Date(a.expiresAt).getTime() < env.now.getTime()) {
    return {
      state: replaceAction(state, { ...a, status: "expired" }),
      result: { status: "expired", action_id: a.id },
    };
  }

  // Re-validate against the CURRENT state.
  validateAction(a.intent, a.payload, env.today, lookupFor(state));

  const d: Draft = {
    parties: [...state.parties],
    entries: [...state.entries],
    reminders: [...state.reminders],
  };
  const p = a.payload;
  let entryId: string | undefined;
  let reversalId: string | undefined;
  let reminderId: string | undefined;

  switch (a.intent) {
    case "record_gave":
      entryId = insertEntry(d, "gave", p, a, env);
      break;
    case "record_got":
      entryId = insertEntry(d, "got", p, a, env);
      break;
    case "record_expense":
      entryId = insertEntry(d, "expense", p, a, env);
      break;
    case "reverse_entry":
      reversalId = insertReversal(d, p.entry_id as string, p.reason, a, env);
      break;
    case "correct_entry": {
      reversalId = insertReversal(d, p.entry_id as string, p.reason, a, env);
      const repl = p.replacement as Record<string, unknown>;
      entryId = insertEntry(d, repl.kind as "gave" | "got" | "expense", repl, a, env);
      break;
    }
    case "set_due_date":
      reminderId = setDueDate(
        d,
        p.party_id as string,
        p.due_date as IsoDate,
        (p.note as string | null | undefined) ?? null,
        env,
      );
      break;
  }

  const result: CommitResult = {
    status: "committed",
    action_id: a.id,
    intent: a.intent,
    ...(entryId ? { entry_id: entryId } : {}),
    ...(reversalId ? { reversal_id: reversalId } : {}),
    ...(reminderId ? { reminder_id: reminderId } : {}),
  };
  return {
    state: replaceAction(
      { ...state, parties: d.parties, entries: d.entries, reminders: d.reminders },
      { ...a, status: "committed", result },
    ),
    result,
  };
}

export function dismissReminder(state: LedgerState, reminderId: string): LedgerState {
  if (!state.reminders.some((r) => r.id === reminderId)) {
    throw new LedgerError("invalid_payload", "reminder not found");
  }
  return {
    ...state,
    reminders: state.reminders.map((r) =>
      r.id === reminderId ? { ...r, status: "dismissed" } : r,
    ),
  };
}

export function markWhatsappLinkOpened(
  state: LedgerState,
  reminderId: string,
  env: EngineEnv,
): LedgerState {
  if (!state.reminders.some((r) => r.id === reminderId)) {
    throw new LedgerError("invalid_payload", "reminder not found");
  }
  return {
    ...state,
    reminders: state.reminders.map((r) =>
      r.id === reminderId ? { ...r, whatsappLinkOpenedAt: env.now.toISOString() } : r,
    ),
  };
}

// ------------------------------------------------------------ derived views

/** Mirrors `public.active_entries`. */
export function activeEntries(state: Pick<LedgerState, "entries">): LedgerEntry[] {
  const reversed = new Set(state.entries.map((e) => e.reversesEntryId).filter(Boolean));
  return state.entries.filter((e) => e.kind !== "reversal" && !reversed.has(e.id));
}

/** Mirrors `public.party_balances`. */
export function partyBalances(state: LedgerState): PartyBalance[] {
  const active = activeEntries(state);
  return state.parties.map((p) => {
    const mine = active.filter((e) => e.partyId === p.id);
    const gave = mine.filter((e) => e.kind === "gave").reduce((s, e) => s + e.amountPaise, 0);
    const got = mine.filter((e) => e.kind === "got").reduce((s, e) => s + e.amountPaise, 0);
    const last = mine.reduce<IsoDate | null>(
      (m, e) => (m === null || e.entryDate > m ? e.entryDate : m),
      null,
    );
    return {
      partyId: p.id,
      name: p.name,
      phone: p.phone,
      notes: p.notes,
      archivedAt: p.archivedAt,
      totalGavePaise: toPaise(gave),
      totalGotPaise: toPaise(got),
      balancePaise: toPaise(gave - got),
      lastEntryDate: last,
      entryCount: mine.length,
    };
  });
}

/** Mirrors `public.reminder_overview`. */
export function reminderOverview(state: LedgerState, today: IsoDate): ReminderView[] {
  const balances = new Map(partyBalances(state).map((b) => [b.partyId, b]));
  return state.reminders.flatMap((r) => {
    const b = balances.get(r.partyId);
    if (!b) return [];
    const state_: ReminderView["state"] =
      r.status === "dismissed"
        ? "dismissed"
        : b.balancePaise <= 0
          ? "settled"
          : r.dueDate < today
            ? "overdue"
            : r.dueDate === today
              ? "due_today"
              : "upcoming";
    return [
      {
        reminderId: r.id,
        partyId: r.partyId,
        partyName: b.name,
        partyPhone: b.phone,
        dueDate: r.dueDate,
        note: r.note,
        status: r.status,
        whatsappLinkOpenedAt: r.whatsappLinkOpenedAt,
        outstandingPaise: toPaise(Math.max(b.balancePaise, 0)),
        state: state_,
      },
    ];
  });
}

/** Mirrors `public.entry_history`. Newest first. */
export function entryHistory(state: LedgerState): EntryView[] {
  const parties = new Map(state.parties.map((p) => [p.id, p.name]));
  const byId = new Map(state.entries.map((e) => [e.id, e]));
  const reversedBy = new Map(
    state.entries.filter((e) => e.reversesEntryId).map((e) => [e.reversesEntryId!, e.id]),
  );
  return state.entries
    .map((e) => {
      const original = e.reversesEntryId ? byId.get(e.reversesEntryId) : undefined;
      return {
        ...e,
        partyName: e.partyId ? (parties.get(e.partyId) ?? null) : null,
        reversedByEntryId: reversedBy.get(e.id) ?? null,
        reversesKind: (original?.kind ?? null) as EntryKind | null,
        reversesCategory: original?.category ?? null,
      };
    })
    .sort(compareEntriesDesc);
}

export function compareEntriesDesc(
  a: Pick<LedgerEntry, "entryDate" | "createdAt">,
  b: Pick<LedgerEntry, "entryDate" | "createdAt">,
): number {
  if (a.entryDate !== b.entryDate) return a.entryDate < b.entryDate ? 1 : -1;
  return a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0;
}

/** Convenience for seeding / tests: create + commit in one step. */
export function proposeAndCommit(
  state: LedgerState,
  input: ActionInput,
  env: EngineEnv,
): { state: LedgerState; result: CommitResult } {
  const created = createPendingAction(state, input, env);
  return commitPendingAction(created.state, created.action.id, env);
}
