"use client";

import type { EntryView } from "@/lib/domain/types";
import type { Language, Translate } from "@/lib/i18n/messages";
import { categoryKey, formatDate, kindKey } from "@/lib/i18n/describe";
import { Amount } from "@/components/ui/money";
import { ArrowDownLeftIcon, ArrowUpRightIcon, ReceiptIcon, UndoIcon } from "@/components/ui/icons";

const STYLE = {
  gave: {
    icon: <ArrowUpRightIcon size={18} />,
    badge: "bg-owed-soft text-owed",
    amount: "text-owed",
  },
  got: {
    icon: <ArrowDownLeftIcon size={18} />,
    badge: "bg-received-soft text-received",
    amount: "text-received",
  },
  expense: { icon: <ReceiptIcon size={18} />, badge: "bg-paper text-ink", amount: "text-ink" },
  reversal: {
    icon: <UndoIcon size={18} />,
    badge: "bg-paper text-ink-muted",
    amount: "text-ink-muted",
  },
} as const;

/** One ledger line. Reversed entries are struck through and labelled (never hidden). */
export function EntryRow({
  entry,
  t,
  lang,
  today,
  showParty = true,
  onClick,
}: {
  entry: EntryView;
  t: Translate;
  lang: Language;
  today: string;
  showParty?: boolean;
  onClick?: () => void;
}) {
  const s = STYLE[entry.kind];
  const reversed = entry.reversedByEntryId !== null;
  const title =
    entry.kind === "reversal"
      ? t("hist.reversalOf", { kind: entry.reversesKind ? t(kindKey(entry.reversesKind)) : "" })
      : entry.kind === "expense" && entry.category
        ? `${t("kind.expense")} · ${t(categoryKey(entry.category))}`
        : t(kindKey(entry.kind));
  const who = showParty ? entry.partyName : null;

  const content = (
    <>
      <span className={`flex size-10 shrink-0 items-center justify-center rounded-full ${s.badge}`}>
        {s.icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className={`truncate font-semibold ${reversed ? "text-ink-muted line-through" : ""}`}>
          {who ?? title}
        </span>
        <span className="truncate text-sm text-ink-muted">
          {who ? `${title} · ` : ""}
          {formatDate(entry.entryDate, lang, t, today)}
          {entry.note ? ` · ${entry.note}` : ""}
        </span>
        {reversed && (
          <span className="mt-0.5 inline-flex w-fit items-center gap-1 rounded-full bg-paper px-2 py-0.5 text-xs font-medium text-ink-muted">
            <UndoIcon size={12} /> {t("hist.reversed")}
          </span>
        )}
      </span>
      <Amount
        paise={entry.amountPaise}
        className={`font-semibold ${reversed ? "text-ink-muted line-through" : s.amount}`}
      />
    </>
  );

  return onClick ? (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left hover:bg-paper"
    >
      {content}
    </button>
  ) : (
    <div className="flex min-h-16 items-center gap-3 px-4 py-3">{content}</div>
  );
}
