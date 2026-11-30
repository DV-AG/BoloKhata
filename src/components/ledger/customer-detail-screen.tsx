"use client";

import Link from "next/link";
import { useState } from "react";
import { todayIst } from "@/lib/domain/dates";
import { formatINR } from "@/lib/domain/money";
import type { EntryView } from "@/lib/domain/types";
import { formatDate } from "@/lib/i18n/describe";
import type { MessageKey } from "@/lib/i18n/messages";
import { errorCodeOf, errorMessageKey } from "@/lib/client/client-error";
import { formatPhone } from "@/lib/domain/validation";
import { useI18n } from "@/components/i18n/language-provider";
import { Button, buttonClass } from "@/components/ui/button";
import { Card, EmptyState, ErrorNotice, Skeleton } from "@/components/ui/feedback";
import {
  ArchiveIcon,
  ArrowDownLeftIcon,
  ArrowUpRightIcon,
  CalendarIcon,
  ChevronLeftIcon,
  EditIcon,
  ListIcon,
  PhoneIcon,
} from "@/components/ui/icons";
import { BalanceBadge } from "@/components/ui/money";
import { useToast } from "@/components/ui/toast";
import { useComposer } from "./entry-composer";
import { EntryRow } from "./entry-row";
import { EntrySheet } from "./entry-sheet";
import { useLedger, useLedgerQuery } from "./ledger-provider";
import { PartyFormSheet } from "./party-form";

export function CustomerDetailScreen({ partyId }: { partyId: string }) {
  const { t, lang } = useI18n();
  const { client, basePath, invalidate } = useLedger();
  const toast = useToast();
  const openComposer = useComposer();
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState<EntryView | null>(null);
  const { data, error, loading, reload } = useLedgerQuery(
    (c) => c.getPartyDetail(partyId),
    [partyId],
  );
  const today = todayIst();

  const back = (
    <Link
      href={`${basePath}/customers`}
      className="flex min-h-11 items-center gap-1 self-start font-semibold text-brand"
    >
      <ChevronLeftIcon size={18} /> {t("nav.customers")}
    </Link>
  );

  if (error && !data) {
    return (
      <>
        {back}
        {errorCodeOf(error) === "party_not_found" ? (
          <EmptyState icon={<ListIcon />} title={t("cust.notFound")} />
        ) : (
          <ErrorNotice
            message={t(errorMessageKey(error))}
            onRetry={reload}
            retryLabel={t("common.retry")}
          />
        )}
      </>
    );
  }
  if (loading && !data) {
    return (
      <>
        {back}
        <Skeleton className="h-48" />
        <Skeleton className="h-64" />
      </>
    );
  }
  if (!data) return null;
  const { party, balance, entries, reminder } = data;
  const archived = party.archivedAt !== null;

  async function toggleArchive() {
    if (!client) return;
    if (!archived && balance.balancePaise > 0) {
      const ok = window.confirm(t("cust.archiveWarn", { amount: formatINR(balance.balancePaise) }));
      if (!ok) return;
    }
    try {
      await client.updateParty(party.id, {
        name: party.name,
        phone: party.phone,
        notes: party.notes,
        archived: !archived,
      });
      invalidate();
    } catch (e) {
      toast({ message: t(errorMessageKey(e)), tone: "error" });
    }
  }

  return (
    <>
      {back}
      <Card className="flex flex-col gap-4 p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="font-display text-2xl font-bold break-words">{party.name}</h1>
            {archived && (
              <span className="w-fit rounded-full bg-paper px-2 py-0.5 text-xs font-medium text-ink-muted">
                {t("cust.archived")}
              </span>
            )}
            {party.phone && <span className="text-ink-muted">{formatPhone(party.phone)}</span>}
            {party.notes && <span className="text-sm text-ink-muted">{party.notes}</span>}
          </div>
          <BalanceBadge paise={balance.balancePaise} t={t} size="lg" />
        </div>

        {reminder && reminder.state !== "settled" && (
          <div className="flex items-center gap-2 rounded-2xl bg-marigold-soft px-4 py-3 text-sm">
            <CalendarIcon size={18} />
            <span className="font-medium">
              {t("cust.dueOn", { date: formatDate(reminder.dueDate, lang, t, today) })}
            </span>
            <span className="ml-auto font-semibold">
              {t(`rem.${reminder.state}` as MessageKey)}
            </span>
          </div>
        )}

        {!archived && (
          <div className="grid grid-cols-2 gap-3">
            <Button
              variant="secondary"
              className="text-owed"
              onClick={() =>
                openComposer({
                  type: "new",
                  kind: "gave",
                  partyId: party.id,
                  partyName: party.name,
                })
              }
            >
              <ArrowUpRightIcon size={18} /> {t("kind.gave")}
            </Button>
            <Button
              variant="secondary"
              className="text-received"
              onClick={() =>
                openComposer({ type: "new", kind: "got", partyId: party.id, partyName: party.name })
              }
            >
              <ArrowDownLeftIcon size={18} /> {t("kind.got")}
            </Button>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {party.phone && (
            <a href={`tel:${party.phone}`} className={buttonClass("ghost", "md", "px-3 text-sm")}>
              <PhoneIcon size={16} /> {t("cust.call")}
            </a>
          )}
          <Button variant="ghost" className="px-3 text-sm" onClick={() => setEditing(true)}>
            <EditIcon size={16} /> {t("cust.edit")}
          </Button>
          <Button variant="ghost" className="px-3 text-sm" onClick={toggleArchive}>
            <ArchiveIcon size={16} /> {archived ? t("cust.unarchive") : t("cust.archive")}
          </Button>
        </div>
      </Card>

      <section className="flex flex-col gap-2">
        <h2 className="font-display text-xl font-semibold">{t("cust.entries")}</h2>
        {entries.length === 0 ? (
          <EmptyState icon={<ListIcon />} title={t("cust.noEntries")} />
        ) : (
          <Card className="overflow-hidden">
            <ul className="divide-y divide-line">
              {entries.map((e) => (
                <li key={e.id}>
                  <EntryRow
                    entry={e}
                    t={t}
                    lang={lang}
                    today={today}
                    showParty={false}
                    onClick={() => setSelected(e)}
                  />
                </li>
              ))}
            </ul>
          </Card>
        )}
      </section>

      {editing && <PartyFormSheet party={party} onClose={() => setEditing(false)} />}
      <EntrySheet entry={selected} onClose={() => setSelected(null)} />
    </>
  );
}
