"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { normalizePartyName } from "@/lib/domain/validation";
import { todayIst } from "@/lib/domain/dates";
import { formatDate } from "@/lib/i18n/describe";
import { errorMessageKey } from "@/lib/client/client-error";
import { useI18n } from "@/components/i18n/language-provider";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, ErrorNotice, Skeleton } from "@/components/ui/feedback";
import { PlusIcon, SearchIcon, UsersIcon } from "@/components/ui/icons";
import { BalanceBadge } from "@/components/ui/money";
import { useLedger, useLedgerQuery } from "./ledger-provider";
import { PartyFormSheet } from "./party-form";

export function CustomersScreen() {
  const { t, lang } = useI18n();
  const { basePath } = useLedger();
  const [showArchived, setShowArchived] = useState(false);
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const { data, error, loading, reload } = useLedgerQuery(
    (c) => c.listBalances({ includeArchived: showArchived }),
    [showArchived],
  );
  const today = todayIst();

  const filtered = useMemo(() => {
    const q = normalizePartyName(query);
    return (data ?? []).filter(
      (b) => !q || normalizePartyName(b.name).includes(q) || (b.phone ?? "").includes(q),
    );
  }, [data, query]);

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-bold">{t("cust.title")}</h1>
        <Button variant="secondary" onClick={() => setAdding(true)}>
          <PlusIcon size={18} /> {t("cust.add")}
        </Button>
      </div>

      <label className="flex items-center gap-2 rounded-2xl bg-surface px-3 ring-1 ring-line focus-within:ring-2 focus-within:ring-brand">
        <SearchIcon size={18} className="text-ink-muted" />
        <span className="sr-only">{t("cust.search")}</span>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("cust.search")}
          className="min-h-12 w-full bg-transparent outline-none placeholder:text-ink-muted"
        />
      </label>

      {error && !data ? (
        <ErrorNotice
          message={t(errorMessageKey(error))}
          onRetry={reload}
          retryLabel={t("common.retry")}
        />
      ) : loading && !data ? (
        <Skeleton className="h-64" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<UsersIcon />}
          title={query ? t("cust.noMatch", { q: query }) : t("cust.emptyTitle")}
          body={query ? undefined : t("cust.emptyBody")}
        />
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-line">
            {filtered.map((b) => (
              <li key={b.partyId}>
                <Link
                  href={`${basePath}/customers/${b.partyId}`}
                  className="flex min-h-16 items-center justify-between gap-3 px-4 py-3 hover:bg-paper"
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-semibold">
                      {b.name}
                      {b.archivedAt && (
                        <span className="ml-2 rounded-full bg-paper px-2 py-0.5 text-xs font-medium text-ink-muted">
                          {t("cust.archived")}
                        </span>
                      )}
                    </span>
                    <span className="truncate text-sm text-ink-muted">
                      {b.lastEntryDate
                        ? t("cust.lastEntry", { date: formatDate(b.lastEntryDate, lang, t, today) })
                        : t("cust.noEntries")}
                    </span>
                  </span>
                  <BalanceBadge paise={b.balancePaise} t={t} />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <label className="flex min-h-11 items-center gap-2 self-start text-sm text-ink-muted">
        <input
          type="checkbox"
          checked={showArchived}
          onChange={(e) => setShowArchived(e.target.checked)}
          className="size-5 accent-[var(--color-brand)]"
        />
        {t("cust.showArchived")}
      </label>

      {adding && <PartyFormSheet onClose={() => setAdding(false)} />}
    </>
  );
}
