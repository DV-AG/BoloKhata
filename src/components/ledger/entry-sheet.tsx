"use client";

import { todayIst } from "@/lib/domain/dates";
import type { EntryView } from "@/lib/domain/types";
import { categoryKey, formatDate, kindKey, modeKey } from "@/lib/i18n/describe";
import type { MessageKey } from "@/lib/i18n/messages";
import { useI18n } from "@/components/i18n/language-provider";
import { Button } from "@/components/ui/button";
import { EditIcon, UndoIcon } from "@/components/ui/icons";
import { Amount } from "@/components/ui/money";
import { Sheet } from "@/components/ui/sheet";
import { useComposer } from "./entry-composer";

/** Entry details with Fix (correction) and Remove (reversal) actions. */
export function EntrySheet({ entry, onClose }: { entry: EntryView | null; onClose: () => void }) {
  const { t, lang } = useI18n();
  const openComposer = useComposer();
  if (!entry) return null;
  const today = todayIst();
  const canChange = entry.kind !== "reversal" && entry.reversedByEntryId === null;

  const rows: [string, string][] = [
    [t("say.on"), formatDate(entry.entryDate, lang, t, today)],
    ...(entry.partyName ? ([[t("cust.name"), entry.partyName]] as [string, string][]) : []),
    ...(entry.category
      ? ([[t("form.category"), t(categoryKey(entry.category))]] as [string, string][])
      : []),
    ...(entry.paymentMode
      ? ([[t("say.mode"), t(modeKey(entry.paymentMode))]] as [string, string][])
      : []),
    ...(entry.note ? ([[t("say.note"), entry.note]] as [string, string][]) : []),
    ["", t(`hist.source.${entry.source}` as MessageKey)],
  ];

  return (
    <Sheet open onClose={onClose} title={t("hist.entryDetails")} closeLabel={t("hist.close")}>
      <div className="flex flex-col gap-1">
        <span className="text-ink-muted">
          {entry.kind === "reversal"
            ? t("hist.reversalOf", {
                kind: entry.reversesKind ? t(kindKey(entry.reversesKind)) : "",
              })
            : t(kindKey(entry.kind))}
        </span>
        <Amount
          paise={entry.amountPaise}
          className={`font-display text-4xl font-semibold ${entry.reversedByEntryId ? "line-through text-ink-muted" : ""}`}
        />
        {entry.reversedByEntryId && (
          <span className="mt-1 inline-flex w-fit items-center gap-1 rounded-full bg-paper px-3 py-1 text-sm font-medium text-ink-muted">
            <UndoIcon size={14} /> {t("hist.reversed")}
          </span>
        )}
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
        {rows.map(([k, v]) => (
          <div key={k + v} className="contents">
            <dt className="text-ink-muted">{k}</dt>
            <dd className="font-medium">{v}</dd>
          </div>
        ))}
      </dl>
      {canChange && (
        <div className="grid grid-cols-2 gap-3">
          <Button
            variant="secondary"
            onClick={() => {
              onClose();
              openComposer({ type: "correct", entry });
            }}
          >
            <EditIcon size={18} /> {t("hist.correct")}
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              onClose();
              openComposer({ type: "reverse", entryId: entry.id });
            }}
          >
            <UndoIcon size={18} /> {t("hist.reverse")}
          </Button>
        </div>
      )}
    </Sheet>
  );
}
