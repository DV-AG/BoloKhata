/**
 * Dialogue planner: decides what the assistant does next, given what was
 * understood, the conversation so far and the user's ledger data.
 * Pure and deterministic (unit-tested). It never writes data: its output is
 * either a question, a message, or an ActionInput that goes through the
 * normal validated draft -> confirmation -> commit path.
 */
import { formatINR, toPaise } from "@/lib/domain/money";
import type {
  ActionInput,
  EntryView,
  ExpenseCategory,
  Intent,
  IsoDate,
  PartyBalance,
  PaymentMode,
} from "@/lib/domain/types";
import { EXPENSE_CATEGORIES } from "@/lib/domain/types";
import type { MessageKey } from "@/lib/i18n/messages";
import { resolveParty } from "./resolve";
import type { Interpretation } from "./types";

export type Say = { key: MessageKey; vars?: Record<string, string | number> };

export type PartyRef = { partyId: string; name: string } | { newName: string };

export interface Draft {
  kind: "gave" | "got" | "expense" | null;
  amountPaise: number | null;
  party: PartyRef | null;
  /** Spoken name awaiting resolution. */
  mention: string | null;
  entryDate: IsoDate | null;
  dueDate: IsoDate | null;
  kal: { past: IsoDate; future: IsoDate } | null;
  category: ExpenseCategory | null;
  paymentMode: PaymentMode | null;
}

export type Slot = "direction" | "amount" | "party" | "category" | "date";

export interface Option {
  value: string;
  label: Say | { text: string };
}

export interface ConversationContext {
  /** The draft currently awaiting "haan" / "nahi". */
  pending: { actionId: string; intent: Intent; draft: Draft | null } | null;
  clarify: { slot: Slot; draft: Draft; attempts: number } | null;
}

export const EMPTY_CONTEXT: ConversationContext = { pending: null, clarify: null };

export type Plan =
  | { type: "propose"; input: ActionInput; draft: Draft | null; warnings: Say[]; replaces?: string }
  | { type: "confirm" }
  | { type: "cancel" }
  | { type: "clarify"; slot: Slot; say: Say; options: Option[]; draft: Draft; attempts: number }
  | { type: "say"; say: Say; suggestForm?: boolean };

export interface PlannerData {
  parties: PartyBalance[];
  /** Newest first. */
  recent: EntryView[];
  today: IsoDate;
  now: Date;
}

const LARGE_AMOUNT_PAISE = 50_000_00;
const DUPLICATE_WINDOW_MS = 10 * 60_000;
const MAX_ATTEMPTS = 3;

function emptyDraft(): Draft {
  return {
    kind: null,
    amountPaise: null,
    party: null,
    mention: null,
    entryDate: null,
    dueDate: null,
    kal: null,
    category: null,
    paymentMode: null,
  };
}

function kindOf(intent: Interpretation["intent"]): Draft["kind"] {
  return intent === "record_gave"
    ? "gave"
    : intent === "record_got"
      ? "got"
      : intent === "record_expense"
        ? "expense"
        : null;
}

/** Overlay what the utterance says onto a draft. */
function merge(d: Draft, it: Interpretation): Draft {
  const next = { ...d };
  const k = kindOf(it.intent);
  if (k) next.kind = k;
  if (it.amount) next.amountPaise = it.amount.paise;
  if (it.partyMention && next.kind !== "expense") {
    next.mention = it.partyMention;
    next.party = null;
  }
  if (it.entryDate) next.entryDate = it.entryDate.date;
  if (it.dueDate) next.dueDate = it.dueDate.date;
  if (it.dateAmbiguous) next.kal = { past: it.dateAmbiguous.past, future: it.dateAmbiguous.future };
  if (it.category) next.category = it.category;
  if (it.paymentMode) next.paymentMode = it.paymentMode;
  if (next.kind === "expense") {
    next.party = null;
    next.mention = null;
  }
  return next;
}

function draftFromPayload(
  intent: Intent,
  p: Record<string, unknown>,
  partyName: string | null,
): Draft | null {
  if (intent !== "record_gave" && intent !== "record_got" && intent !== "record_expense")
    return null;
  const d = emptyDraft();
  d.kind = intent === "record_gave" ? "gave" : intent === "record_got" ? "got" : "expense";
  d.amountPaise = typeof p.amount_paise === "number" ? p.amount_paise : null;
  if (typeof p.party_id === "string") d.party = { partyId: p.party_id, name: partyName ?? "" };
  if (typeof p.new_party_name === "string") d.party = { newName: p.new_party_name };
  d.entryDate = typeof p.entry_date === "string" ? p.entry_date : null;
  d.dueDate = typeof p.due_date === "string" ? p.due_date : null;
  d.category = (p.category as ExpenseCategory | undefined) ?? null;
  d.paymentMode = (p.payment_mode as PaymentMode | undefined) ?? null;
  return d;
}

export { draftFromPayload };

const partyName = (r: PartyRef) => ("partyId" in r ? r.name : r.newName);

function clarify(slot: Slot, draft: Draft, attempts: number, extra?: Option[]): Plan {
  const amount = draft.amountPaise ? formatINR(toPaise(draft.amountPaise)) : "";
  switch (slot) {
    case "direction":
      return {
        type: "clarify",
        slot,
        draft,
        attempts,
        say: { key: "voice.askDirection" },
        options: [
          { value: "gave", label: { key: "voice.optGave", vars: { amount } } },
          { value: "got", label: { key: "voice.optGot", vars: { amount } } },
          { value: "expense", label: { key: "kind.expense" } },
        ],
      };
    case "amount":
      return {
        type: "clarify",
        slot,
        draft,
        attempts,
        say: { key: "voice.askAmount" },
        options: [],
      };
    case "party":
      return {
        type: "clarify",
        slot,
        draft,
        attempts,
        say: extra?.length ? { key: "voice.askWhichParty" } : { key: "voice.askParty" },
        options: extra ?? [],
      };
    case "category":
      return {
        type: "clarify",
        slot,
        draft,
        attempts,
        say: { key: "voice.askCategory" },
        options: EXPENSE_CATEGORIES.map((c) => ({
          value: c,
          label: { key: `cat.${c}` as MessageKey },
        })),
      };
    case "date":
      return {
        type: "clarify",
        slot,
        draft,
        attempts,
        say: { key: "voice.askKal" },
        options: [
          { value: "past", label: { key: "voice.optPast", vars: { date: draft.kal?.past ?? "" } } },
          {
            value: "future",
            label: { key: "voice.optFuture", vars: { date: draft.kal?.future ?? "" } },
          },
        ],
      };
  }
}

/** Ask for the next missing piece, or produce the action. */
function complete(draft: Draft, data: PlannerData, replaces?: string): Plan {
  if (!draft.kind) return clarify("direction", draft, 0);
  if (draft.amountPaise === null) return clarify("amount", draft, 0);

  if (draft.kind !== "expense") {
    if (!draft.party) {
      if (!draft.mention) return clarify("party", draft, 0);
      const r = resolveParty(draft.mention, data.parties);
      if (r.type === "match") {
        draft = { ...draft, party: { partyId: r.party.partyId, name: r.party.name } };
      } else if (r.type === "new") {
        draft = { ...draft, party: { newName: r.name } };
      } else {
        return clarify("party", draft, 0, [
          ...r.candidates.map((c) => ({ value: c.partyId, label: { text: c.name } })),
          {
            value: `new:${draft.mention}`,
            label: { key: "voice.optNewParty", vars: { name: draft.mention } },
          },
        ]);
      }
    }
  } else if (!draft.category) {
    return clarify("category", draft, 0);
  }

  if (draft.kal) {
    // "kal" with an unclear tense: when giving credit "kal" may be the due date.
    return clarify("date", draft, 0);
  }

  const payload: Record<string, unknown> = {
    amount_paise: draft.amountPaise,
    entry_date: draft.entryDate && draft.entryDate <= data.today ? draft.entryDate : data.today,
  };
  if (draft.paymentMode && draft.kind !== "gave") payload.payment_mode = draft.paymentMode;
  if (draft.kind === "expense") payload.category = draft.category;
  if (draft.kind !== "expense" && draft.party) {
    if ("partyId" in draft.party) payload.party_id = draft.party.partyId;
    else payload.new_party_name = draft.party.newName;
  }
  if (draft.kind === "gave" && draft.dueDate && draft.dueDate >= data.today)
    payload.due_date = draft.dueDate;

  const intent: Intent =
    draft.kind === "gave" ? "record_gave" : draft.kind === "got" ? "record_got" : "record_expense";
  return {
    type: "propose",
    input: { intent, payload, source: "voice" },
    draft,
    warnings: warningsFor(draft, data),
    replaces,
  };
}

function warningsFor(draft: Draft, data: PlannerData): Say[] {
  const w: Say[] = [];
  const amount = draft.amountPaise ?? 0;
  if (amount >= LARGE_AMOUNT_PAISE) w.push({ key: "voice.warnLarge" });
  if (draft.kind === "got" && draft.party && "partyId" in draft.party) {
    const id = draft.party.partyId;
    const b = data.parties.find((p) => p.partyId === id);
    if (b && b.balancePaise > 0 && amount > b.balancePaise) {
      w.push({
        key: "voice.warnOverpay",
        vars: { name: b.name, balance: formatINR(b.balancePaise) },
      });
    }
  }
  const partyId = draft.party && "partyId" in draft.party ? draft.party.partyId : null;
  const dup = data.recent.find(
    (e) =>
      e.kind === draft.kind &&
      e.amountPaise === amount &&
      e.partyId === partyId &&
      e.reversedByEntryId === null &&
      data.now.getTime() - Date.parse(e.createdAt) < DUPLICATE_WINDOW_MS,
  );
  if (dup) w.push({ key: "voice.warnDuplicate" });
  return w;
}

/** Does this utterance change anything about a draft? */
function carriesChange(it: Interpretation): boolean {
  return (
    !!it.amount ||
    !!it.partyMention ||
    !!it.category ||
    !!it.entryDate ||
    !!it.dueDate ||
    !!it.paymentMode ||
    it.intent === "record_gave" ||
    it.intent === "record_got" ||
    it.intent === "record_expense"
  );
}

/** Plan the response to one utterance. */
const PAST_WORDS = /\b(beet|bit|beeta|bita|pichh|pichl|gaya|yesterday|past|purana)|बीत|पिछ|गया/i;
const FUTURE_WORDS = /\b(aane|aanewala|agla|agle|tomorrow|future|next)|आने|अगल/i;

export function planTurn(
  it: Interpretation,
  ctx: ConversationContext,
  data: PlannerData,
  text = "",
): Plan {
  // 1. A draft is waiting for confirmation.
  if (ctx.pending) {
    if (it.intent === "confirm") return { type: "confirm" };
    // A bare word is only a customer correction if it names an existing customer
    // ("kuch aur" must not become a new customer called "Kuch").
    if (it.partyMention && it.intent !== "record_gave" && it.intent !== "record_got") {
      const r = resolveParty(it.partyMention, data.parties);
      if (r.type === "new") it = { ...it, partyMention: null };
    }
    if (carriesChange(it) && ctx.pending.draft) {
      // Spoken correction: "500 nahi 600", "Suresh ko", "mile the".
      return complete(merge(ctx.pending.draft, it), data, ctx.pending.actionId);
    }
    if (it.intent === "deny") return { type: "cancel" };
    return { type: "say", say: { key: "voice.confirmHint" } };
  }

  // 2. We asked a question; this is the answer.
  if (ctx.clarify) {
    const { slot, attempts } = ctx.clarify;
    let draft = ctx.clarify.draft;
    if (it.intent === "deny" && !carriesChange(it))
      return { type: "say", say: { key: "voice.cancelled" } };
    if (slot === "date" && draft.kal) {
      if (it.entryDate || PAST_WORDS.test(text)) {
        draft = { ...draft, entryDate: it.entryDate?.date ?? draft.kal.past, kal: null };
      } else if (it.dueDate || FUTURE_WORDS.test(text)) {
        draft = { ...draft, dueDate: it.dueDate?.date ?? draft.kal.future, kal: null };
      }
      it = { ...it, dateAmbiguous: null };
    }
    draft = merge(draft, it);
    const plan = complete(draft, data);
    if (plan.type === "clarify" && plan.slot === slot) {
      if (attempts + 1 >= MAX_ATTEMPTS) {
        return { type: "say", say: { key: "voice.useForm" }, suggestForm: true };
      }
      return { ...plan, attempts: attempts + 1 };
    }
    return plan;
  }

  // 3. A fresh request.
  switch (it.intent) {
    case "confirm":
    case "deny":
      return { type: "say", say: { key: "voice.nothingPending" } };
    case "help":
      return { type: "say", say: { key: "voice.help" } };
    case "query":
      return { type: "say", say: { key: "voice.queryLater" } };
    case "payable":
      return { type: "say", say: { key: "voice.payable" } };
    case "unknown":
      return { type: "say", say: { key: "voice.notUnderstood" }, suggestForm: true };
    case "reverse_last": {
      const last = data.recent.find((e) => e.kind !== "reversal" && e.reversedByEntryId === null);
      if (!last) return { type: "say", say: { key: "voice.nothingToUndo" } };
      return {
        type: "propose",
        input: { intent: "reverse_entry", payload: { entry_id: last.id }, source: "voice" },
        draft: null,
        warnings: [],
      };
    }
    case "set_due_date": {
      if (!it.partyMention || !it.dueDate)
        return { type: "say", say: { key: "voice.notUnderstood" } };
      const r = resolveParty(it.partyMention, data.parties);
      if (r.type !== "match") {
        return {
          type: "say",
          say: { key: "voice.partyNotFound", vars: { name: it.partyMention } },
        };
      }
      return {
        type: "propose",
        input: {
          intent: "set_due_date",
          payload: { party_id: r.party.partyId, due_date: it.dueDate.date },
          source: "voice",
        },
        draft: null,
        warnings: [],
      };
    }
    default: {
      if (it.amountAmbiguous && !it.amount) {
        return clarify("amount", merge(emptyDraft(), it), 0);
      }
      return complete(merge(emptyDraft(), it), data);
    }
  }
}

/** Apply a tapped option (customer choice, direction, category, which "kal"). */
export function applyOption(ctx: ConversationContext, value: string, data: PlannerData): Plan {
  if (!ctx.clarify) return { type: "say", say: { key: "voice.nothingPending" } };
  let d = ctx.clarify.draft;
  switch (ctx.clarify.slot) {
    case "direction":
      if (value === "gave" || value === "got" || value === "expense") d = { ...d, kind: value };
      break;
    case "category":
      if ((EXPENSE_CATEGORIES as readonly string[]).includes(value))
        d = { ...d, category: value as ExpenseCategory };
      break;
    case "date":
      if (d.kal) {
        d =
          value === "past"
            ? { ...d, entryDate: d.kal.past, kal: null }
            : { ...d, dueDate: d.kal.future, kal: null };
      }
      break;
    case "party": {
      if (value.startsWith("new:")) {
        d = { ...d, party: { newName: value.slice(4) }, mention: null };
      } else {
        const p = data.parties.find((x) => x.partyId === value);
        if (p) d = { ...d, party: { partyId: p.partyId, name: p.name }, mention: null };
      }
      break;
    }
    case "amount":
      break;
  }
  return complete(d, data);
}

export function describeDraftParty(d: Draft | null): string | null {
  return d?.party ? partyName(d.party) : null;
}
