/**
 * BoloKhata agent-skill CLI.
 *
 * Bundled by `npm run build:skill` into skills/bolokhata/scripts/bolokhata.mjs,
 * a single dependency-free file for Node.js 18+. It reuses the app's tested
 * ledger engine, Hinglish parser and planner, so the skill follows exactly the
 * same financial rules as the BoloKhata app:
 *   - money in integer paise, append-only entries, balances always derived;
 *   - every change is a draft that must be confirmed before it is saved;
 *   - amounts come only from the deterministic Indian-number parser.
 *
 * Every command prints one JSON object on stdout.
 */
import { randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
  copyFileSync,
} from "node:fs";
import { dirname, resolve } from "node:path";
import { z } from "zod";
import { isIsoDate, todayIst } from "@/lib/domain/dates";
import {
  cancelPendingAction,
  commitPendingAction,
  createParty,
  createPendingAction,
  emptyLedgerState,
  entryHistory,
  partyBalances,
  reminderOverview,
  updateParty,
  type EngineEnv,
  type LedgerState,
} from "@/lib/domain/ledger-engine";
import { formatINR, toPaise } from "@/lib/domain/money";
import { computeDashboard } from "@/lib/domain/summary";
import {
  EXPENSE_CATEGORIES,
  PAYMENT_MODES,
  type ActionInput,
  type EntryView,
  type ExpenseCategory,
  type Intent,
  type PartyBalance,
  type PaymentMode,
} from "@/lib/domain/types";
import { formatPhone, isUuid, LedgerError } from "@/lib/domain/validation";
import { buildDemoSeed } from "@/lib/demo/seed";
import { ledgerStateSchema } from "@/lib/demo/storage";
import {
  describeAction,
  formatDate,
  summarizeEntry,
  type DescribeContext,
} from "@/lib/i18n/describe";
import {
  isLanguage,
  translatorFor,
  type Language,
  type MessageKey,
  type Translate,
} from "@/lib/i18n/messages";
import { parseDates } from "@/lib/nlu/dates";
import { findNumberPhrases } from "@/lib/nlu/numbers";
import {
  applyOption,
  EMPTY_CONTEXT,
  planTurn,
  type ConversationContext,
  type Option,
  type Plan,
  type PlannerData,
  type Say,
} from "@/lib/nlu/planner";
import { resolveParty } from "@/lib/nlu/resolve";
import { interpretRules } from "@/lib/nlu/rules";
import { tokenize } from "@/lib/nlu/text";

const VERSION = "1.0.0";
const FORMAT = "bolokhata-skill-ledger";

// ------------------------------------------------------------------ data file

const profileSchema = z.object({
  businessName: z.string().max(120).nullable(),
  ownerName: z.string().max(80).nullable(),
  upiVpa: z
    .string()
    .regex(/^[A-Za-z0-9._-]{2,256}@[A-Za-z][A-Za-z0-9.-]{1,63}$/)
    .nullable(),
  lang: z.enum(["hinglish", "hi", "en"]),
});

const fileSchema = z.object({
  format: z.literal(FORMAT),
  version: z.literal(1),
  createdAt: z.string(),
  profile: profileSchema,
  state: ledgerStateSchema,
  conversation: z.unknown(),
});

type Profile = z.infer<typeof profileSchema>;
interface LedgerFile {
  format: typeof FORMAT;
  version: 1;
  createdAt: string;
  profile: Profile;
  state: LedgerState;
  conversation: ConversationContext;
}

class CliError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

function dataPath(flags: Flags): string {
  const p =
    (flags.data as string | undefined) ??
    process.env.BOLOKHATA_DATA ??
    "bolokhata-data/ledger.json";
  return resolve(p);
}

function load(path: string): LedgerFile {
  if (!existsSync(path)) {
    throw new CliError("no_ledger", `No ledger at ${path}. Run "init" first.`, { path });
  }
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw new CliError(
      "corrupt_ledger",
      `The ledger at ${path} is not valid JSON. A backup may exist at ${path}.bak.`,
    );
  }
  const parsed = fileSchema.safeParse(json);
  if (!parsed.success) {
    throw new CliError(
      "corrupt_ledger",
      `The ledger at ${path} failed validation and was not changed. A backup may exist at ${path}.bak.`,
    );
  }
  const conv = parsed.data.conversation as ConversationContext | null | undefined;
  return {
    ...(parsed.data as unknown as LedgerFile),
    conversation: conv && typeof conv === "object" ? conv : EMPTY_CONTEXT,
  };
}

/** Atomic write: temp file + rename; the previous version is kept as .bak. */
function save(path: string, file: LedgerFile): void {
  mkdirSync(dirname(path), { recursive: true });
  if (existsSync(path)) copyFileSync(path, `${path}.bak`);
  const tmp = `${path}.tmp-${process.pid}`;
  writeFileSync(tmp, JSON.stringify(file, null, 2) + "\n", "utf8");
  renameSync(tmp, path);
}

// --------------------------------------------------------------------- args

type Flags = Record<string, string | boolean>;

function parseArgs(argv: string[]): { cmd: string; args: string[]; flags: Flags } {
  const args: string[] = [];
  const flags: Flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a.startsWith("--")) {
      const eq = a.indexOf("=");
      const k = eq === -1 ? a.slice(2) : a.slice(2, eq);
      const v = eq === -1 ? undefined : a.slice(eq + 1);
      if (v !== undefined) flags[k] = v;
      else if (argv[i + 1] !== undefined && !argv[i + 1]!.startsWith("--")) flags[k] = argv[++i]!;
      else flags[k] = true;
    } else args.push(a);
  }
  return { cmd: args.shift() ?? "help", args, flags };
}

const str = (v: string | boolean | undefined) => (typeof v === "string" ? v : undefined);

// -------------------------------------------------------------------- helpers

interface Ctx {
  path: string;
  file: LedgerFile;
  lang: Language;
  t: Translate;
  today: string;
  env: EngineEnv;
}

function context(flags: Flags, file: LedgerFile, path: string): Ctx {
  const lang = isLanguage(flags.lang) ? flags.lang : file.profile.lang;
  const todayFlag = str(flags.today);
  if (todayFlag && !isIsoDate(todayFlag))
    throw new CliError("invalid_date", "--today must be YYYY-MM-DD");
  const today = todayFlag ?? todayIst();
  // With --today (tests), use late evening IST on that day, one second later per
  // stored record, so timestamps stay ordered across separate commands.
  const records =
    file.state.entries.length + file.state.pendingActions.length + file.state.parties.length;
  const now = todayFlag
    ? new Date(Date.parse(`${todayFlag}T17:30:00Z`) + records * 1000)
    : new Date();
  return {
    path,
    file,
    lang,
    t: translatorFor(lang),
    today,
    env: { now, today, newId: randomUUID },
  };
}

const rupees = (p: number) => formatINR(toPaise(p));

function renderSay(say: Say, c: Ctx): string {
  const vars = { ...(say.vars ?? {}) };
  if (typeof vars.date === "string" && isIsoDate(vars.date))
    vars.date = formatDate(vars.date, c.lang, c.t, c.today);
  return c.t(say.key, vars).trim();
}
const renderOption = (o: Option, c: Ctx) =>
  "text" in o.label ? o.label.text : renderSay(o.label, c);

function balancesView(state: LedgerState, includeArchived = false) {
  return partyBalances(state)
    .filter((b) => includeArchived || b.archivedAt === null)
    .sort((a, b) => a.name.localeCompare(b.name));
}

function balanceLabel(b: PartyBalance, t: Translate): string {
  if (b.balancePaise > 0) return `${t("bal.owes")} ${rupees(b.balancePaise)}`;
  if (b.balancePaise < 0) return `${t("bal.advance")} ${rupees(-b.balancePaise)}`;
  return t("bal.settled");
}

function partyJson(b: PartyBalance, c: Ctx) {
  return {
    id: b.partyId,
    name: b.name,
    phone: b.phone ? formatPhone(b.phone) : null,
    balance_paise: b.balancePaise,
    balance: rupees(b.balancePaise),
    status: b.balancePaise > 0 ? "owes_you" : b.balancePaise < 0 ? "advance" : "settled",
    label: balanceLabel(b, c.t),
    last_entry_date: b.lastEntryDate,
    archived: b.archivedAt !== null,
  };
}

function entryJson(e: EntryView, c: Ctx) {
  return {
    id: e.id,
    kind: e.kind,
    customer: e.partyName,
    amount_paise: e.amountPaise,
    amount: rupees(e.amountPaise),
    date: e.entryDate,
    category: e.category,
    payment_mode: e.paymentMode,
    note: e.note,
    reversed: e.reversedByEntryId !== null,
    reverses_entry_id: e.reversesEntryId,
    summary: summarizeEntry(e, c.lang, c.t, c.today),
  };
}

/** Find one existing customer by id or (fuzzy) name. */
function findParty(state: LedgerState, ref: string): PartyBalance {
  const live = balancesView(state);
  if (isUuid(ref)) {
    const p = balancesView(state, true).find((b) => b.partyId === ref);
    if (p) return p;
  }
  const r = resolveParty(ref, live);
  if (r.type === "match") return r.party;
  if (r.type === "ambiguous") {
    throw new CliError(
      "ambiguous_customer",
      `More than one customer matches "${ref}". Ask which one.`,
      {
        candidates: r.candidates.map((b) => ({ id: b.partyId, name: b.name })),
      },
    );
  }
  throw new CliError("customer_not_found", `No customer matches "${ref}".`, {
    hint: "Check the name with `customers`, or pass --new-customer to create one with the entry.",
  });
}

function parseAmount(text: string): number {
  const phrases = findNumberPhrases(tokenize(text));
  if (phrases.length !== 1) {
    throw new CliError(
      "invalid_amount",
      `Could not read exactly one amount from "${text}". Ask the user how much.`,
    );
  }
  return phrases[0]!.paise;
}

function parseDateArg(text: string | undefined, c: Ctx, role: "entry" | "due"): string | undefined {
  if (!text) return undefined;
  if (isIsoDate(text)) return text;
  const tokens = tokenize(text);
  const d = parseDates(tokens, c.today);
  if (role === "entry" && d.entry) return d.entry.date;
  if (role === "due" && d.due) return d.due.date;
  if (role === "due" && d.entry && d.entry.date >= c.today) return d.entry.date;
  if (d.ambiguous) {
    throw new CliError(
      "ambiguous_date",
      `"${text}" can mean ${d.ambiguous.past} or ${d.ambiguous.future}. Ask which.`,
      {
        options: { past: d.ambiguous.past, future: d.ambiguous.future },
      },
    );
  }
  throw new CliError("invalid_date", `Could not understand the date "${text}". Use YYYY-MM-DD.`);
}

/** Entries in the order they were recorded, newest first ("last" = last recorded). */
function recordedOrder(state: LedgerState): EntryView[] {
  return entryHistory(state).sort((a, b) =>
    a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0,
  );
}

function plannerData(c: Ctx): PlannerData {
  return {
    parties: balancesView(c.file.state),
    recent: recordedOrder(c.file.state),
    today: c.today,
    now: c.env.now,
  };
}

function describeContext(state: LedgerState, payload: Record<string, unknown>): DescribeContext {
  const nameOf = (id: unknown) =>
    typeof id === "string" ? (state.parties.find((p) => p.id === id)?.name ?? null) : null;
  const replacement = payload.replacement as Record<string, unknown> | undefined;
  return {
    partyName: nameOf(payload.party_id),
    entry:
      typeof payload.entry_id === "string"
        ? (entryHistory(state).find((e) => e.id === payload.entry_id) ?? null)
        : null,
    replacementPartyName: nameOf(replacement?.party_id),
  };
}

/** Create a validated draft (pending action) and return its read-back. */
function propose(c: Ctx, input: ActionInput, warnings: Say[] = [], replaces?: string) {
  let state = c.file.state;
  if (replaces) {
    try {
      state = cancelPendingAction(state, replaces).state;
    } catch {
      // already resolved: nothing to cancel
    }
  }
  const r = createPendingAction(state, input, c.env);
  const desc = describeAction(
    r.action.intent,
    r.action.payload,
    describeContext(r.state, r.action.payload),
    c.lang,
    c.t,
    c.today,
  );
  const warn = warnings.map((w) => renderSay(w, c));
  c.file.state = r.state;
  return {
    status: "awaiting_confirmation",
    action_id: r.action.id,
    intent: r.action.intent,
    readback: desc.sentence,
    details: desc.rows,
    warnings: warn,
    expires_at: r.action.expiresAt,
    replaced_action_id: replaces ?? null,
    say: [
      `${desc.sentence}${desc.rows.length ? ` (${desc.rows.map((r) => `${r.label}: ${r.value}`).join("; ")})` : ""}.`,
      ...warn,
      c.t("voice.confirmPrompt"),
    ].join(" "),
    next: `Show the read-back to the user. Only if they clearly say yes, run: confirm ${r.action.id}`,
  };
}

function pendingId(c: Ctx, given: string | undefined): string {
  if (given) return given;
  const id = c.file.conversation.pending?.actionId;
  if (id) return id;
  const open = c.file.state.pendingActions.filter((a) => a.status === "pending");
  if (open.length === 1) return open[0]!.id;
  throw new CliError("action_not_found", "No draft is waiting for confirmation.");
}

// ------------------------------------------------------------------ commands

function cmdInit(flags: Flags) {
  const path = dataPath(flags);
  if (existsSync(path) && !flags.force) {
    throw new CliError(
      "ledger_exists",
      `A ledger already exists at ${path}. Use it, or pass --force to start over (the old file is kept as .bak).`,
    );
  }
  const lang = isLanguage(flags.lang) ? flags.lang : "hinglish";
  const upi = str(flags.upi) ?? null;
  const profile = profileSchema.safeParse({
    businessName: str(flags.business) ?? null,
    ownerName: str(flags.owner) ?? null,
    upiVpa: upi,
    lang,
  });
  if (!profile.success)
    throw new CliError(
      "invalid_payload",
      "Profile values are not valid (check the UPI ID format, e.g. name@bank).",
    );
  const today = str(flags.today) && isIsoDate(str(flags.today)) ? str(flags.today)! : todayIst();
  const state = flags.demo ? buildDemoSeed(today, randomUUID) : emptyLedgerState();
  const file: LedgerFile = {
    format: FORMAT,
    version: 1,
    createdAt: new Date().toISOString(),
    profile: profile.data,
    state,
    conversation: EMPTY_CONTEXT,
  };
  save(path, file);
  return {
    path,
    demo: !!flags.demo,
    customers: state.parties.length,
    say: flags.demo
      ? `Demo ledger created at ${path} with sample customers. This is sample data, not real accounts.`
      : `New ledger created at ${path}.`,
  };
}

function cmdSay(c: Ctx, text: string) {
  if (!text.trim()) throw new CliError("invalid_payload", "Nothing to understand.");
  const it = interpretRules(text, c.today);
  const plan = planTurn(it, c.file.conversation, plannerData(c), text);
  return { understood: it, ...applyPlan(c, plan) };
}

function cmdChoose(c: Ctx, value: string) {
  if (!c.file.conversation.clarify)
    throw new CliError("nothing_to_answer", "No question is waiting for an answer.");
  return applyPlan(c, applyOption(c.file.conversation, value, plannerData(c)));
}

function applyPlan(c: Ctx, plan: Plan): Record<string, unknown> {
  switch (plan.type) {
    case "propose": {
      const out = propose(c, plan.input, plan.warnings, plan.replaces);
      c.file.conversation = {
        pending: { actionId: out.action_id, intent: plan.input.intent, draft: plan.draft },
        clarify: null,
      };
      return out;
    }
    case "confirm":
      return cmdConfirm(c, undefined);
    case "cancel":
      return cmdCancel(c, undefined);
    case "clarify":
      c.file.conversation = {
        pending: null,
        clarify: { slot: plan.slot, draft: plan.draft, attempts: plan.attempts },
      };
      return {
        status: "needs_answer",
        question: renderSay(plan.say, c),
        slot: plan.slot,
        options: plan.options.map((o) => ({ value: o.value, label: renderOption(o, c) })),
        say: renderSay(plan.say, c),
        next: "Ask the user. Pass their reply to `say`, or a chosen option value to `choose`.",
      };
    case "say": {
      const keepPending = !!c.file.conversation.pending && plan.say.key === "voice.confirmHint";
      if (!keepPending) c.file.conversation = EMPTY_CONTEXT;
      return {
        status: keepPending ? "awaiting_confirmation" : "info",
        say: renderSay(plan.say, c),
        suggest_form: !!plan.suggestForm,
      };
    }
  }
}

function cmdConfirm(c: Ctx, id: string | undefined) {
  const actionId = pendingId(c, id);
  const r = commitPendingAction(c.file.state, actionId, c.env);
  c.file.state = r.state;
  c.file.conversation = EMPTY_CONTEXT;
  if (r.result.status === "expired") {
    return { status: "expired", action_id: actionId, say: c.t("confirm.expired") };
  }
  return {
    status: "saved",
    action_id: actionId,
    entry_id: r.result.entry_id ?? null,
    reversal_id: r.result.reversal_id ?? null,
    reminder_id: r.result.reminder_id ?? null,
    already_saved: !!r.result.idempotent_replay,
    say: c.t("voice.saved"),
  };
}

function cmdCancel(c: Ctx, id: string | undefined) {
  const actionId = pendingId(c, id);
  c.file.state = cancelPendingAction(c.file.state, actionId).state;
  c.file.conversation = EMPTY_CONTEXT;
  return { status: "cancelled", action_id: actionId, say: c.t("voice.cancelled") };
}

function cmdPropose(c: Ctx, kindArg: string | undefined, flags: Flags) {
  const kind =
    kindArg === "gave" || kindArg === "credit"
      ? "gave"
      : kindArg === "got" || kindArg === "payment"
        ? "got"
        : kindArg === "expense"
          ? "expense"
          : null;
  if (!kind) throw new CliError("invalid_intent", "Use: propose gave|got|expense ...");
  const amountText = str(flags.amount);
  if (!amountText)
    throw new CliError(
      "invalid_amount",
      '--amount is required (digits or words, e.g. "dhai hazaar").',
    );
  const payload: Record<string, unknown> = {
    amount_paise: parseAmount(amountText),
    entry_date: parseDateArg(str(flags.date), c, "entry") ?? c.today,
  };
  const note = str(flags.note);
  if (note) payload.note = note;
  const mode = str(flags.mode);
  if (mode) {
    if (!(PAYMENT_MODES as readonly string[]).includes(mode))
      throw new CliError("invalid_payload", `--mode must be one of ${PAYMENT_MODES.join(", ")}`);
    if (kind !== "gave") payload.payment_mode = mode as PaymentMode;
  }
  const warnings: Say[] = [];
  if (kind === "expense") {
    const cat = str(flags.category);
    if (!cat || !(EXPENSE_CATEGORIES as readonly string[]).includes(cat)) {
      throw new CliError(
        "invalid_payload",
        `--category is required for expenses: ${EXPENSE_CATEGORIES.join(", ")}`,
      );
    }
    payload.category = cat as ExpenseCategory;
  } else {
    const newName = str(flags["new-customer"]);
    const ref = str(flags.customer) ?? str(flags.party);
    if (newName) payload.new_party_name = newName.trim();
    else if (ref) {
      const p = findParty(c.file.state, ref);
      payload.party_id = p.partyId;
      if (
        kind === "got" &&
        p.balancePaise > 0 &&
        (payload.amount_paise as number) > p.balancePaise
      ) {
        warnings.push({
          key: "voice.warnOverpay",
          vars: { name: p.name, balance: rupees(p.balancePaise) },
        });
      }
    } else
      throw new CliError(
        "customer_not_found",
        "--customer NAME (or --new-customer NAME) is required.",
      );
    const due = parseDateArg(str(flags.due), c, "due");
    if (due) {
      if (kind !== "gave")
        throw new CliError("invalid_payload", "--due is only for credit given (gave).");
      payload.due_date = due;
    }
  }
  if ((payload.amount_paise as number) >= 5_000_000) warnings.unshift({ key: "voice.warnLarge" });
  const intent: Intent =
    kind === "gave" ? "record_gave" : kind === "got" ? "record_got" : "record_expense";
  const out = propose(c, { intent, payload, source: "text" }, warnings);
  c.file.conversation = {
    pending: { actionId: out.action_id, intent, draft: null },
    clarify: null,
  };
  return out;
}

function activeEntryRef(state: LedgerState, ref: string): EntryView {
  const history = recordedOrder(state);
  const e =
    ref === "last"
      ? history.find((x) => x.kind !== "reversal" && x.reversedByEntryId === null)
      : history.find((x) => x.id === ref);
  if (!e)
    throw new CliError(
      "entry_not_found",
      ref === "last" ? "There is no entry to remove." : `No entry with id ${ref}.`,
    );
  return e;
}

function cmdReverse(c: Ctx, ref: string | undefined, flags: Flags) {
  const e = activeEntryRef(c.file.state, ref ?? "last");
  const payload: Record<string, unknown> = { entry_id: e.id };
  if (str(flags.reason)) payload.reason = str(flags.reason);
  const out = propose(c, { intent: "reverse_entry", payload, source: "text" });
  c.file.conversation = {
    pending: { actionId: out.action_id, intent: "reverse_entry", draft: null },
    clarify: null,
  };
  return out;
}

function cmdCorrect(c: Ctx, ref: string | undefined, flags: Flags) {
  if (!ref)
    throw new CliError(
      "entry_not_found",
      "Use: correct <entry-id|last> [--amount ...] [--customer ...] [--kind ...] [--date ...]",
    );
  const e = activeEntryRef(c.file.state, ref);
  if (e.kind === "reversal")
    throw new CliError("not_reversible", "A reversal cannot be corrected.");
  const kindArg = str(flags.kind);
  const kind = kindArg === "gave" || kindArg === "got" || kindArg === "expense" ? kindArg : e.kind;
  const repl: Record<string, unknown> = {
    kind,
    amount_paise: str(flags.amount) ? parseAmount(str(flags.amount)!) : e.amountPaise,
    entry_date: parseDateArg(str(flags.date), c, "entry") ?? e.entryDate,
  };
  if (kind === "expense") {
    const cat = str(flags.category) ?? e.category;
    if (!cat)
      throw new CliError(
        "invalid_payload",
        "--category is required when correcting to an expense.",
      );
    repl.category = cat;
  } else {
    const ref2 = str(flags.customer);
    const partyId = ref2 ? findParty(c.file.state, ref2).partyId : e.partyId;
    if (!partyId)
      throw new CliError(
        "customer_not_found",
        "--customer is required when correcting an expense into credit or payment.",
      );
    repl.party_id = partyId;
  }
  const note = str(flags.note) ?? e.note;
  if (note) repl.note = note;
  const mode = str(flags.mode) ?? e.paymentMode;
  if (mode && kind !== "gave") repl.payment_mode = mode;
  const payload: Record<string, unknown> = { entry_id: e.id, replacement: repl };
  if (str(flags.reason)) payload.reason = str(flags.reason);
  const out = propose(c, { intent: "correct_entry", payload, source: "text" });
  c.file.conversation = {
    pending: { actionId: out.action_id, intent: "correct_entry", draft: null },
    clarify: null,
  };
  return out;
}

function cmdDue(c: Ctx, customer: string | undefined, dateText: string | undefined) {
  if (!customer || !dateText)
    throw new CliError(
      "invalid_payload",
      'Use: due "<customer>" "<date, e.g. 15 tareekh or 2026-12-20>"',
    );
  const p = findParty(c.file.state, customer);
  const due = parseDateArg(dateText, c, "due");
  if (!due) throw new CliError("invalid_date", "Could not read the due date.");
  const out = propose(c, {
    intent: "set_due_date",
    payload: { party_id: p.partyId, due_date: due },
    source: "text",
  });
  c.file.conversation = {
    pending: { actionId: out.action_id, intent: "set_due_date", draft: null },
    clarify: null,
  };
  return out;
}

function cmdBalance(c: Ctx, customer: string | undefined) {
  if (!customer) {
    const d = computeDashboard(
      balancesView(c.file.state),
      entryHistory(c.file.state),
      activeReminders(c),
      c.today,
    );
    return {
      to_collect: rupees(d.toCollectPaise),
      to_collect_paise: d.toCollectPaise,
      customers_owing: d.customersOwing,
      advances: rupees(d.advancePaise),
      say: `${c.t("dash.toCollect")}: ${rupees(d.toCollectPaise)} (${c.t("dash.toCollectHint", { count: d.customersOwing })}).`,
    };
  }
  const p = findParty(c.file.state, customer);
  const entries = entryHistory(c.file.state)
    .filter((e) => e.partyId === p.partyId)
    .slice(0, 10);
  const reminder = activeReminders(c).find((r) => r.partyId === p.partyId) ?? null;
  return {
    customer: partyJson(p, c),
    due_date: reminder?.dueDate ?? null,
    reminder_state: reminder?.state ?? null,
    recent_entries: entries.map((e) => entryJson(e, c)),
    say: `${p.name}: ${balanceLabel(p, c.t)}.${reminder && reminder.state !== "settled" ? ` ${c.t("cust.dueOn", { date: formatDate(reminder.dueDate, c.lang, c.t, c.today) })}.` : ""}`,
  };
}

function activeReminders(c: Ctx) {
  return reminderOverview(c.file.state, c.today).filter((r) => r.status === "active");
}

function cmdSummary(c: Ctx) {
  const d = computeDashboard(
    balancesView(c.file.state),
    entryHistory(c.file.state),
    activeReminders(c),
    c.today,
  );
  const tot = (x: typeof d.todayTotals) => ({
    received: rupees(x.gotPaise),
    credit_given: rupees(x.gavePaise),
    expenses: rupees(x.expensePaise),
  });
  return {
    today: d.today,
    to_collect: rupees(d.toCollectPaise),
    customers_owing: d.customersOwing,
    advances: rupees(d.advancePaise),
    today_totals: tot(d.todayTotals),
    month_totals: tot(d.monthTotals),
    top_owing: d.topOwing.map((b) => ({ name: b.name, owes: rupees(b.balancePaise) })),
    due_soon: d.dueReminders.map((r) => ({
      name: r.partyName,
      due_date: r.dueDate,
      state: r.state,
      outstanding: rupees(r.outstandingPaise),
    })),
    recent: d.recent.map((e) => entryJson(e, c)),
    say: [
      `${c.t("dash.toCollect")}: ${rupees(d.toCollectPaise)}.`,
      `${c.t("dash.today")}: ${c.t("dash.got")} ${rupees(d.todayTotals.gotPaise)}, ${c.t("dash.gave")} ${rupees(d.todayTotals.gavePaise)}, ${c.t("dash.expense")} ${rupees(d.todayTotals.expensePaise)}.`,
    ].join(" "),
  };
}

function cmdCustomers(c: Ctx, flags: Flags) {
  const list = balancesView(c.file.state, !!flags.archived);
  return { count: list.length, customers: list.map((b) => partyJson(b, c)) };
}

function cmdCustomerAdd(c: Ctx, name: string | undefined, flags: Flags) {
  if (!name)
    throw new CliError("invalid_payload", 'Use: customer-add "<name>" [--phone ...] [--notes ...]');
  const r = createParty(
    c.file.state,
    { name, phone: str(flags.phone) ?? null, notes: str(flags.notes) ?? null },
    c.env,
  );
  c.file.state = r.state;
  return {
    customer: { id: r.party.id, name: r.party.name, phone: r.party.phone },
    say: `${r.party.name}: ${c.t("confirm.saved")}.`,
  };
}

function cmdCustomerEdit(c: Ctx, ref: string | undefined, flags: Flags) {
  if (!ref)
    throw new CliError(
      "invalid_payload",
      'Use: customer-edit "<name or id>" [--name ...] [--phone ...] [--notes ...] [--archive|--unarchive]',
    );
  const b = isUuid(ref)
    ? balancesView(c.file.state, true).find((x) => x.partyId === ref)
    : findParty(c.file.state, ref);
  if (!b) throw new CliError("customer_not_found", `No customer ${ref}.`);
  const existing = c.file.state.parties.find((p) => p.id === b.partyId)!;
  const archived = flags.archive ? true : flags.unarchive ? false : undefined;
  const r = updateParty(
    c.file.state,
    b.partyId,
    {
      name: str(flags.name) ?? existing.name,
      phone: flags.phone === true ? null : (str(flags.phone) ?? existing.phone),
      notes: str(flags.notes) ?? existing.notes,
      archived,
    },
    c.env,
  );
  c.file.state = r.state;
  const warning =
    archived && b.balancePaise > 0
      ? c.t("cust.archiveWarn", { amount: rupees(b.balancePaise) })
      : null;
  return {
    customer: {
      id: r.party.id,
      name: r.party.name,
      phone: r.party.phone,
      archived: r.party.archivedAt !== null,
    },
    warning,
    say: c.t("confirm.saved"),
  };
}

function cmdHistory(c: Ctx, flags: Flags) {
  let list = entryHistory(c.file.state);
  const ref = str(flags.customer);
  if (ref) {
    const p = findParty(c.file.state, ref);
    list = list.filter((e) => e.partyId === p.partyId);
  }
  const kind = str(flags.kind);
  if (kind) list = list.filter((e) => e.kind === kind);
  const limit = Math.min(Math.max(Number(str(flags.limit) ?? 20) || 20, 1), 500);
  return { count: list.length, entries: list.slice(0, limit).map((e) => entryJson(e, c)) };
}

function cmdReminders(c: Ctx) {
  const order = { overdue: 0, due_today: 1, upcoming: 2, settled: 3, dismissed: 4 } as const;
  const list = activeReminders(c)
    .filter((r) => r.state !== "settled")
    .sort((a, b) => order[a.state] - order[b.state] || a.dueDate.localeCompare(b.dueDate));
  return {
    count: list.length,
    reminders: list.map((r) => ({
      customer: r.partyName,
      due_date: r.dueDate,
      state: r.state,
      state_label: c.t(`rem.${r.state}` as MessageKey),
      outstanding: rupees(r.outstandingPaise),
      phone: r.partyPhone ? formatPhone(r.partyPhone) : null,
    })),
    say:
      list.length === 0
        ? c.lang === "en"
          ? "No payments are due."
          : c.lang === "hi"
            ? "कोई भुगतान बाकी नहीं है।"
            : "Koi payment baaki nahi hai."
        : list
            .map(
              (r) =>
                `${r.partyName}: ${rupees(r.outstandingPaise)} (${c.t(`rem.${r.state}` as MessageKey)}, ${formatDate(r.dueDate, c.lang, c.t, c.today)})`,
            )
            .join("; "),
  };
}

const WA_TEMPLATES: Record<
  Language,
  (v: {
    name: string;
    amount: string;
    business: string;
    due: string | null;
    upi: string | null;
  }) => string
> = {
  hinglish: (v) =>
    `Namaste ${v.name} ji, ${v.business} se ek yaad: aapka ${v.amount} baaki hai${v.due ? `, jo ${v.due} tak dena tha` : ""}. ` +
    `${v.upi ? `UPI se bhej sakte hain: ${v.upi}. ` : ""}Dhanyavaad!`,
  hi: (v) =>
    `नमस्ते ${v.name} जी, ${v.business} की ओर से याद दिलाना था: आपका ${v.amount} बाकी है${v.due ? `, जो ${v.due} तक देना था` : ""}। ` +
    `${v.upi ? `UPI से भेज सकते हैं: ${v.upi}। ` : ""}धन्यवाद!`,
  en: (v) =>
    `Hello ${v.name}, a friendly reminder from ${v.business}: ${v.amount} is pending${v.due ? `, due on ${v.due}` : ""}. ` +
    `${v.upi ? `You can pay by UPI: ${v.upi}. ` : ""}Thank you!`,
};

function cmdWhatsapp(c: Ctx, customer: string | undefined) {
  if (!customer) throw new CliError("invalid_payload", 'Use: whatsapp "<customer>"');
  const p = findParty(c.file.state, customer);
  if (p.balancePaise <= 0) {
    return { status: "nothing_due", customer: p.name, say: `${p.name}: ${balanceLabel(p, c.t)}.` };
  }
  const reminder = activeReminders(c).find((r) => r.partyId === p.partyId);
  const amount = rupees(p.balancePaise);
  const business =
    c.file.profile.businessName ??
    (c.lang === "en" ? "your shop" : c.lang === "hi" ? "आपकी दुकान" : "aapki dukaan");
  const upiVpa = c.file.profile.upiVpa;
  const upiLink = upiVpa
    ? `upi://pay?pa=${encodeURIComponent(upiVpa)}&pn=${encodeURIComponent(business)}&am=${(p.balancePaise / 100).toFixed(2)}&cu=INR`
    : null;
  const message = WA_TEMPLATES[c.lang]({
    name: p.name,
    amount,
    business,
    due: reminder ? formatDate(reminder.dueDate, c.lang, c.t, c.today) : null,
    upi: upiLink,
  });
  const digits = p.phone ? p.phone.replace(/[^\d]/g, "") : null;
  const link = `https://wa.me/${digits ?? ""}?text=${encodeURIComponent(message)}`;
  return {
    status: "link_ready",
    customer: p.name,
    phone: p.phone ? formatPhone(p.phone) : null,
    outstanding: amount,
    message,
    whatsapp_link: link,
    upi_link: upiLink,
    sent: false,
    note: "Opening the link only prepares the message in WhatsApp. It is NOT sent until the user presses Send there. Never tell the user it was sent.",
    say:
      c.lang === "en"
        ? "Here is the reminder message and WhatsApp link."
        : c.lang === "hi"
          ? "यह रहा याद दिलाने का संदेश और WhatsApp लिंक।"
          : "Yeh raha reminder message aur WhatsApp link.",
  };
}

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v);
  // Neutralise spreadsheet formulas and quote everything.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

function cmdExport(c: Ctx, flags: Flags) {
  const rows = entryHistory(c.file.state).slice().reverse();
  if (flags.csv) {
    const header = [
      "date",
      "kind",
      "customer",
      "amount_rupees",
      "category",
      "payment_mode",
      "note",
      "reversed",
      "entry_id",
      "reverses_entry_id",
    ];
    const lines = rows.map((e) =>
      [
        e.entryDate,
        e.kind,
        e.partyName,
        (e.amountPaise / 100).toFixed(2),
        e.category,
        e.paymentMode,
        e.note,
        e.reversedByEntryId ? "yes" : "no",
        e.id,
        e.reversesEntryId,
      ]
        .map(csvCell)
        .join(","),
    );
    const out = str(flags.out);
    const csv = [header.map(csvCell).join(","), ...lines].join("\n") + "\n";
    if (out) {
      writeFileSync(resolve(out), csv, "utf8");
      return {
        path: resolve(out),
        rows: rows.length,
        say: `Exported ${rows.length} entries to ${resolve(out)}.`,
      };
    }
    return { rows: rows.length, csv };
  }
  return { rows: rows.length, entries: rows.map((e) => entryJson(e, c)) };
}

function cmdParse(c: Ctx, text: string) {
  const it = interpretRules(text, c.today);
  return {
    understood: it,
    amount: it.amount ? rupees(it.amount.paise) : null,
    kind: it.intent,
    customer_mention: it.partyMention,
    note: "Read-only: nothing was changed.",
  };
}

const SELFTEST_CASES: [string, string, number | null][] = [
  ["Ramesh ko dhai hazaar udhaar diye", "record_gave", 250000],
  ["सुनीता से पाँच सौ मिले", "record_got", 50000],
  ["Gupta ji ne 1200 UPI se bheje", "record_got", 120000],
  ["saade teen sau ka saman le gaya Raju", "record_gave", 35000],
  ["sava do lakh udhaar Mohan ko", "record_gave", 22500000],
  ["auto ka kharcha 250", "record_expense", 25000],
  ["Irfan 15 tareekh tak dega", "set_due_date", null],
  ["pichhli entry hatao", "reverse_last", null],
  ["haan ji", "confirm", null],
];

function cmdSelftest() {
  const today = "2026-11-30";
  const failures: string[] = [];
  for (const [text, intent, paise] of SELFTEST_CASES) {
    const it = interpretRules(text, today);
    if (it.intent !== intent) failures.push(`${text}: intent ${it.intent} (expected ${intent})`);
    if (paise !== null && it.amount?.paise !== paise)
      failures.push(`${text}: amount ${it.amount?.paise ?? "none"} (expected ${paise})`);
  }
  // Ledger rules: draft -> confirm -> idempotent -> reversal restores balance.
  let s = emptyLedgerState();
  const env: EngineEnv = { now: new Date(`${today}T06:30:00Z`), today, newId: randomUUID };
  const p = createParty(s, { name: "Test Customer" }, env);
  s = p.state;
  const a = createPendingAction(
    s,
    {
      intent: "record_gave",
      payload: { party_id: p.party.id, amount_paise: 50000, entry_date: today },
      source: "text",
    },
    env,
  );
  s = a.state;
  if (s.entries.length !== 0) failures.push("draft wrote an entry before confirmation");
  const c1 = commitPendingAction(s, a.action.id, env);
  s = c1.state;
  const c2 = commitPendingAction(s, a.action.id, env);
  if (!c2.result.idempotent_replay || c2.state.entries.length !== 1)
    failures.push("double confirm was not idempotent");
  const rev = createPendingAction(
    s,
    { intent: "reverse_entry", payload: { entry_id: c1.result.entry_id }, source: "text" },
    env,
  );
  s = commitPendingAction(rev.state, rev.action.id, env).state;
  if (partyBalances(s)[0]!.balancePaise !== 0)
    failures.push("reversal did not restore the balance");
  try {
    createPendingAction(
      s,
      {
        intent: "record_got",
        payload: { party_id: p.party.id, amount_paise: 0, entry_date: today },
        source: "text",
      },
      env,
    );
    failures.push("a zero amount was accepted");
  } catch {
    // expected
  }
  return {
    passed: failures.length === 0,
    checks: SELFTEST_CASES.length + 4,
    failures,
    node: process.version,
    say:
      failures.length === 0
        ? "All BoloKhata self-tests passed."
        : `${failures.length} self-test(s) failed.`,
  };
}

const HELP = `BoloKhata skill CLI v${VERSION} — every command prints JSON.
Global: --data <path> (or BOLOKHATA_DATA; default ./bolokhata-data/ledger.json)  --lang hinglish|hi|en
Setup:      init [--business NAME] [--owner NAME] [--upi name@bank] [--lang L] [--demo] [--force]
Talk:       say "<what the user said>"     choose <option-value>
Record:     propose gave|got|expense --amount "<words or digits>" [--customer NAME | --new-customer NAME]
                    [--date "<kal / 3 din pehle / YYYY-MM-DD>"] [--due "<15 tareekh / 7 din mein>"]
                    [--category stock|rent|salary|transport|electricity|food|repairs|other] [--mode cash|upi|bank|other] [--note TEXT]
            due "<customer>" "<date>"      reverse <entry-id|last> [--reason TEXT]
            correct <entry-id|last> [--amount ..] [--customer ..] [--kind gave|got|expense] [--date ..] [--category ..]
Confirm:    confirm [action-id]            cancel [action-id]
Read:       balance [customer]  summary  customers [--archived]  history [--customer NAME] [--kind K] [--limit N]
            reminders  whatsapp "<customer>"  export [--csv] [--out FILE]  parse "<text>"
Customers:  customer-add "<name>" [--phone ..] [--notes ..]
            customer-edit "<name|id>" [--name ..] [--phone ..] [--notes ..] [--archive|--unarchive]
Checks:     selftest   version`;

// -------------------------------------------------------------------- main

const WRITES = new Set([
  "say",
  "choose",
  "propose",
  "confirm",
  "cancel",
  "reverse",
  "correct",
  "due",
  "customer-add",
  "customer-edit",
]);

function run(argv: string[]): Record<string, unknown> {
  const { cmd, args, flags } = parseArgs(argv);
  if (cmd === "help" || flags.help) return { help: HELP };
  if (cmd === "version") return { version: VERSION };
  if (cmd === "selftest") return cmdSelftest();
  if (cmd === "init") return cmdInit(flags);

  const path = dataPath(flags);
  const file = load(path);
  const c = context(flags, file, path);
  let out: Record<string, unknown>;
  switch (cmd) {
    case "say":
      out = cmdSay(c, args.join(" "));
      break;
    case "choose":
      out = cmdChoose(c, args[0] ?? "");
      break;
    case "propose":
      out = cmdPropose(c, args[0], flags);
      break;
    case "confirm":
      out = cmdConfirm(c, args[0]);
      break;
    case "cancel":
      out = cmdCancel(c, args[0]);
      break;
    case "reverse":
      out = cmdReverse(c, args[0], flags);
      break;
    case "correct":
      out = cmdCorrect(c, args[0], flags);
      break;
    case "due":
      out = cmdDue(c, args[0], args.slice(1).join(" ") || undefined);
      break;
    case "balance":
      out = cmdBalance(c, args.join(" ") || undefined);
      break;
    case "summary":
      out = cmdSummary(c);
      break;
    case "customers":
      out = cmdCustomers(c, flags);
      break;
    case "customer-add":
      out = cmdCustomerAdd(c, args.join(" ") || undefined, flags);
      break;
    case "customer-edit":
      out = cmdCustomerEdit(c, args.join(" ") || undefined, flags);
      break;
    case "history":
      out = cmdHistory(c, flags);
      break;
    case "reminders":
      out = cmdReminders(c);
      break;
    case "whatsapp":
      out = cmdWhatsapp(c, args.join(" ") || undefined);
      break;
    case "export":
      out = cmdExport(c, flags);
      break;
    case "parse":
      out = cmdParse(c, args.join(" "));
      break;
    default:
      throw new CliError("unknown_command", `Unknown command "${cmd}". Run "help".`);
  }
  if (WRITES.has(cmd)) save(path, c.file);
  return out;
}

function main() {
  let result: Record<string, unknown>;
  let code = 0;
  try {
    result = { ok: true, ...run(process.argv.slice(2)) };
  } catch (e) {
    code = 1;
    if (e instanceof CliError)
      result = { ok: false, error: { code: e.code, message: e.message, ...e.extra } };
    else if (e instanceof LedgerError) {
      const t = translatorFor("en");
      const key = `err.${e.code}` as Parameters<Translate>[0];
      result = { ok: false, error: { code: e.code, message: e.message, say: t(key) } };
    } else
      result = {
        ok: false,
        error: { code: "internal_error", message: e instanceof Error ? e.message : String(e) },
      };
  }
  process.stdout.write(JSON.stringify(result, null, 2) + "\n");
  process.exitCode = code;
}

main();
