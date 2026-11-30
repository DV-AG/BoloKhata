/**
 * Human-readable read-back of a pending action and of ledger entries.
 * Built ONLY from the stored payload and database context, so what the user
 * confirms is exactly what will be committed. Numbers are formatted from
 * integer paise.
 */
import { daysBetween } from "@/lib/domain/dates";
import { formatINR, toPaise } from "@/lib/domain/money";
import type {
  EntryKind,
  EntryView,
  ExpenseCategory,
  Intent,
  IsoDate,
  PaymentMode,
} from "@/lib/domain/types";
import type { Language, MessageKey, Translate } from "./messages";

const MONTHS: Record<Language, string[]> = {
  hinglish: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  hi: ["जन॰", "फ़र॰", "मार्च", "अप्रैल", "मई", "जून", "जुल॰", "अग॰", "सित॰", "अक्तू॰", "नव॰", "दिस॰"],
};

/** "Aaj", "Kal (beeta)", or "7 Dec" (with year when not the current year). */
export function formatDate(date: IsoDate, lang: Language, t: Translate, today?: IsoDate): string {
  if (today) {
    const diff = daysBetween(today, date);
    if (diff === 0) return t("date.today");
    if (diff === -1) return t("date.yesterday");
    if (diff === 1) return t("date.tomorrow");
  }
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const base = `${d} ${MONTHS[lang][m - 1]}`;
  return today && today.slice(0, 4) === String(y) ? base : `${base} ${y}`;
}

export const kindKey = (k: EntryKind): MessageKey => `kind.${k}` as MessageKey;
export const categoryKey = (c: ExpenseCategory): MessageKey => `cat.${c}` as MessageKey;
export const modeKey = (m: PaymentMode): MessageKey => `mode.${m}` as MessageKey;

export interface DescribeContext {
  /** Name of the customer referenced by payload.party_id (from the database). */
  partyName?: string | null;
  /** The entry referenced by payload.entry_id (reverse / correct). */
  entry?: EntryView | null;
  /** Name of the customer referenced by replacement.party_id (correct). */
  replacementPartyName?: string | null;
}

export interface ActionDescription {
  sentence: string;
  rows: { label: string; value: string }[];
}

type Obj = Record<string, unknown>;

function amountOf(p: Obj): string {
  return formatINR(toPaise(p.amount_paise as number));
}

/** One-line summary of an existing entry, e.g. "Udhaar diya · Ramesh · ₹1,000 · 7 Dec". */
export function summarizeEntry(e: EntryView, lang: Language, t: Translate, today?: IsoDate) {
  const label =
    e.kind === "reversal"
      ? t("hist.reversalOf", { kind: e.reversesKind ? t(kindKey(e.reversesKind)) : "" })
      : t(kindKey(e.kind));
  const who = e.partyName ?? (e.category ? t(categoryKey(e.category)) : null);
  return [label, who, formatINR(e.amountPaise), formatDate(e.entryDate, lang, t, today)]
    .filter(Boolean)
    .join(" · ");
}

function entrySentence(kind: string, p: Obj, name: string, t: Translate): string {
  if (kind === "gave") return t("say.gave", { name, amount: amountOf(p) });
  if (kind === "got") return t("say.got", { name, amount: amountOf(p) });
  return t("say.expense", {
    amount: amountOf(p),
    category: t(categoryKey(p.category as ExpenseCategory)),
  });
}

function entryRows(p: Obj, lang: Language, t: Translate, today?: IsoDate) {
  const rows: { label: string; value: string }[] = [
    { label: t("say.on"), value: formatDate(p.entry_date as IsoDate, lang, t, today) },
  ];
  if (typeof p.due_date === "string") {
    rows.push({ label: t("say.dueBy"), value: formatDate(p.due_date, lang, t, today) });
  }
  if (typeof p.payment_mode === "string") {
    rows.push({ label: t("say.mode"), value: t(modeKey(p.payment_mode as PaymentMode)) });
  }
  if (typeof p.note === "string" && p.note.trim() !== "") {
    rows.push({ label: t("say.note"), value: p.note.trim() });
  }
  return rows;
}

export function describeAction(
  intent: Intent,
  payload: Obj,
  ctx: DescribeContext,
  lang: Language,
  t: Translate,
  today?: IsoDate,
): ActionDescription {
  const partyName =
    typeof payload.new_party_name === "string"
      ? payload.new_party_name.trim()
      : (ctx.partyName ?? "?");

  switch (intent) {
    case "record_gave":
    case "record_got":
    case "record_expense": {
      const kind = intent === "record_gave" ? "gave" : intent === "record_got" ? "got" : "expense";
      const rows = entryRows(payload, lang, t, today);
      if (typeof payload.new_party_name === "string") {
        rows.push({ label: t("cust.name"), value: t("say.newCustomer") });
      }
      return { sentence: entrySentence(kind, payload, partyName, t), rows };
    }
    case "reverse_entry": {
      const entry = ctx.entry ? summarizeEntry(ctx.entry, lang, t, today) : "?";
      const rows = [];
      if (typeof payload.reason === "string" && payload.reason.trim() !== "") {
        rows.push({ label: t("say.note"), value: payload.reason.trim() });
      }
      return { sentence: t("say.reverse", { entry }), rows };
    }
    case "correct_entry": {
      const repl = payload.replacement as Obj;
      const name = ctx.replacementPartyName ?? "?";
      return {
        sentence: t("say.correct"),
        rows: [
          {
            label: t("say.old"),
            value: ctx.entry ? summarizeEntry(ctx.entry, lang, t, today) : "?",
          },
          {
            label: t("say.new"),
            value: `${entrySentence(repl.kind as string, repl, name, t)} · ${formatDate(
              repl.entry_date as IsoDate,
              lang,
              t,
              today,
            )}`,
          },
          ...entryRows(repl, lang, t, today).slice(1),
        ],
      };
    }
    case "set_due_date":
      return {
        sentence: t("say.setDue", {
          name: partyName,
          date: formatDate(payload.due_date as IsoDate, lang, t, today),
        }),
        rows: [],
      };
  }
}
