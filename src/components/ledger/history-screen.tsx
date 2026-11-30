"use client";

import { useMemo, useState } from "react";
import { todayIst } from "@/lib/domain/dates";
import type { EntryKind, EntryView } from "@/lib/domain/types";
import { formatDate } from "@/lib/i18n/describe";
import { errorMessageKey } from "@/lib/client/client-error";
import { useI18n } from "@/components/i18n/language-provider";
import { Card, EmptyState, ErrorNotice, Skeleton } from "@/components/ui/feedback";
import { ListIcon } from "@/components/ui/icons";
import { EntryRow } from "./entry-row";
import { EntrySheet } from "./entry-sheet";
import { useLedgerQuery } from "./ledger-provider";

type Filter = "all" | Exclude<EntryKind, "reversal">;

export function HistoryScreen() {
  const { t, lang } = useI18n();
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<EntryView | null>(null);
  const { data, error, loading, reload } = useLedgerQuery((c) => c.listEntries());
  const today = todayIst();

  const groups = useMemo(() => {
    const list = (data ?? []).filter(
      (e) =>
        filter === "all" ||
        e.kind === filter ||
        (e.kind === "reversal" && e.reversesKind === filter),
    );
    const map = new Map<string, EntryView[]>();
    for (const e of list) map.set(e.entryDate, [...(map.get(e.entryDate) ?? []), e]);
    return [...map.entries()];
  }, [data, filter]);

  const filters: { key: Filter; label: string }[] = [
    { key: "all", label: t("hist.filterAll") },
    { key: "gave", label: t("kind.gave") },
    { key: "got", label: t("kind.got") },
    { key: "expense", label: t("kind.expense") },
  ];

  return (
    <>
      <h1 className="font-display text-2xl font-bold">{t("hist.title")}</h1>
      <div
        role="tablist"
        aria-label={t("hist.title")}
        className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1"
      >
        {filters.map((f) => (
          <button
            key={f.key}
            role="tab"
            aria-selected={filter === f.key}
            type="button"
            onClick={() => setFilter(f.key)}
            className={`min-h-11 shrink-0 rounded-full px-4 text-sm font-semibold ring-1 ${
              filter === f.key
                ? "bg-ink text-paper ring-ink"
                : "bg-surface ring-line hover:bg-paper"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error && !data ? (
        <ErrorNotice
          message={t(errorMessageKey(error))}
          onRetry={reload}
          retryLabel={t("common.retry")}
        />
      ) : loading && !data ? (
        <Skeleton className="h-80" />
      ) : groups.length === 0 ? (
        <EmptyState icon={<ListIcon />} title={t("hist.empty")} />
      ) : (
        groups.map(([date, entries]) => (
          <section key={date} className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-ink-muted">
              {formatDate(date, lang, t, today)}
            </h2>
            <Card className="overflow-hidden">
              <ul className="divide-y divide-line">
                {entries.map((e) => (
                  <li key={e.id}>
                    <EntryRow
                      entry={e}
                      t={t}
                      lang={lang}
                      today={today}
                      onClick={() => setSelected(e)}
                    />
                  </li>
                ))}
              </ul>
            </Card>
          </section>
        ))
      )}
      <EntrySheet entry={selected} onClose={() => setSelected(null)} />
    </>
  );
}
