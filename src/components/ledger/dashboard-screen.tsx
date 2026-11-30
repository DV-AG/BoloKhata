"use client";

import Link from "next/link";
import { useState } from "react";
import type { Paise } from "@/lib/domain/money";
import type { EntryView, ReminderView } from "@/lib/domain/types";
import { formatDate } from "@/lib/i18n/describe";
import type { MessageKey } from "@/lib/i18n/messages";
import { errorMessageKey } from "@/lib/client/client-error";
import { useI18n } from "@/components/i18n/language-provider";
import { Card, EmptyState, ErrorNotice, Skeleton } from "@/components/ui/feedback";
import {
  ArrowDownLeftIcon,
  ArrowUpRightIcon,
  CalendarIcon,
  ChevronRightIcon,
  ReceiptIcon,
} from "@/components/ui/icons";
import { Amount } from "@/components/ui/money";
import { useVoice } from "@/components/voice/voice-provider";
import { MicIcon } from "@/components/ui/icons";
import { useComposer } from "./entry-composer";
import { EntryRow } from "./entry-row";
import { EntrySheet } from "./entry-sheet";
import { useLedger, useLedgerQuery } from "./ledger-provider";

const REMINDER_STYLE: Record<ReminderView["state"], string> = {
  overdue: "bg-owed text-surface",
  due_today: "bg-marigold text-ink",
  upcoming: "bg-paper text-ink",
  settled: "bg-received-soft text-received",
  dismissed: "bg-paper text-ink-muted",
};

export function DashboardScreen() {
  const { t, lang } = useI18n();
  const { basePath } = useLedger();
  const openComposer = useComposer();
  const voice = useVoice();
  const { data, error, loading, reload } = useLedgerQuery((c) => c.getDashboard());
  const [selected, setSelected] = useState<EntryView | null>(null);

  if (error && !data) {
    return (
      <ErrorNotice
        message={t(errorMessageKey(error))}
        onRetry={reload}
        retryLabel={t("common.retry")}
      />
    );
  }
  if (loading && !data) {
    return (
      <div className="flex flex-col gap-4" aria-busy="true" aria-label={t("common.loading")}>
        <Skeleton className="h-40" />
        <Skeleton className="h-24" />
        <Skeleton className="h-56" />
      </div>
    );
  }
  if (!data) return null;
  const d = data;
  const isEmpty = d.customerCount === 0 && d.recent.length === 0;

  return (
    <>
      <button
        type="button"
        onClick={() => voice.open({ listen: true })}
        className="flex items-center gap-4 rounded-[var(--radius-card)] bg-marigold-soft p-4 text-left ring-1 ring-marigold/40 transition-colors hover:bg-marigold/30"
      >
        <span className="flex size-16 shrink-0 items-center justify-center rounded-full bg-marigold text-ink shadow-md">
          <MicIcon size={30} />
        </span>
        <span className="flex flex-col gap-0.5">
          <span className="font-display text-xl font-semibold">{t("voice.title")}</span>
          <span className="text-sm text-ink-muted">{t("voice.example")}</span>
        </span>
      </button>

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-1 bg-brand px-5 pb-5 pt-5 text-paper">
          <span className="flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-paper/80">
            <ArrowUpRightIcon size={16} /> {t("dash.toCollect")}
          </span>
          <Amount paise={d.toCollectPaise} className="font-display text-5xl font-bold" />
          <span className="text-paper/80">
            {t("dash.toCollectHint", { count: d.customersOwing })}
          </span>
          {d.advancePaise > 0 && (
            <span className="mt-1 text-sm text-paper/80">
              {t("dash.advance")}:{" "}
              <Amount paise={d.advancePaise} className="font-semibold text-paper" />
            </span>
          )}
        </div>
        <div className="grid grid-cols-3 divide-x divide-line">
          <QuickAction
            label={t("dash.quickGave")}
            icon={<ArrowUpRightIcon />}
            tone="text-owed bg-owed-soft"
            onClick={() => openComposer({ type: "new", kind: "gave" })}
          />
          <QuickAction
            label={t("dash.quickGot")}
            icon={<ArrowDownLeftIcon />}
            tone="text-received bg-received-soft"
            onClick={() => openComposer({ type: "new", kind: "got" })}
          />
          <QuickAction
            label={t("dash.quickExpense")}
            icon={<ReceiptIcon />}
            tone="text-ink bg-paper"
            onClick={() => openComposer({ type: "new", kind: "expense" })}
          />
        </div>
      </Card>

      {isEmpty ? (
        <EmptyState
          icon={<ReceiptIcon />}
          title={t("dash.emptyTitle")}
          body={t("dash.emptyBody")}
        />
      ) : (
        <>
          <section aria-labelledby="totals-h" className="flex flex-col gap-3">
            <h2 id="totals-h" className="sr-only">
              {t("dash.today")} / {t("dash.thisMonth")}
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <TotalsCard title={t("dash.today")} totals={d.todayTotals} t={t} />
              <TotalsCard title={t("dash.thisMonth")} totals={d.monthTotals} t={t} />
            </div>
          </section>

          {d.dueReminders.length > 0 && (
            <Section title={t("dash.due")}>
              <ul className="divide-y divide-line">
                {d.dueReminders.map((r) => (
                  <li key={r.reminderId}>
                    <Link
                      href={`${basePath}/customers/${r.partyId}`}
                      className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-paper"
                    >
                      <CalendarIcon size={20} className="shrink-0 text-ink-muted" />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate font-semibold">{r.partyName}</span>
                        <span className="text-sm text-ink-muted">
                          {t("cust.dueOn", { date: formatDate(r.dueDate, lang, t, d.today) })}
                        </span>
                      </span>
                      <span className="flex flex-col items-end gap-1">
                        <Amount paise={r.outstandingPaise} className="font-semibold" />
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${REMINDER_STYLE[r.state]}`}
                        >
                          {t(`rem.${r.state}` as MessageKey)}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {d.topOwing.length > 0 && (
            <Section
              title={t("dash.topOwing")}
              link={{ href: `${basePath}/customers`, label: t("dash.seeAll") }}
            >
              <ul className="divide-y divide-line">
                {d.topOwing.map((b) => (
                  <li key={b.partyId}>
                    <Link
                      href={`${basePath}/customers/${b.partyId}`}
                      className="flex min-h-14 items-center justify-between gap-3 px-4 py-3 hover:bg-paper"
                    >
                      <span className="truncate font-semibold">{b.name}</span>
                      <span className="flex items-center gap-2">
                        <Amount paise={b.balancePaise} className="font-semibold text-owed" />
                        <ChevronRightIcon size={18} className="text-ink-muted" />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {d.recent.length > 0 && (
            <Section
              title={t("dash.recent")}
              link={{ href: `${basePath}/history`, label: t("dash.seeAll") }}
            >
              <ul className="divide-y divide-line">
                {d.recent.map((e) => (
                  <li key={e.id}>
                    <EntryRow
                      entry={e}
                      t={t}
                      lang={lang}
                      today={d.today}
                      onClick={() => setSelected(e)}
                    />
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </>
      )}
      <EntrySheet entry={selected} onClose={() => setSelected(null)} />
    </>
  );
}

function QuickAction({
  label,
  icon,
  tone,
  onClick,
}: {
  label: string;
  icon: React.ReactNode;
  tone: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-20 flex-col items-center justify-center gap-1.5 px-2 py-3 text-sm font-semibold hover:bg-paper"
    >
      <span className={`flex size-10 items-center justify-center rounded-full ${tone}`}>
        {icon}
      </span>
      {label}
    </button>
  );
}

function TotalsCard({
  title,
  totals,
  t,
}: {
  title: string;
  totals: { gavePaise: Paise; gotPaise: Paise; expensePaise: Paise };
  t: (k: MessageKey) => string;
}) {
  return (
    <Card className="flex flex-col gap-2 p-4">
      <span className="font-display text-lg font-semibold">{title}</span>
      <Line
        label={t("dash.got")}
        paise={totals.gotPaise}
        className="text-received"
        icon={<ArrowDownLeftIcon size={14} />}
      />
      <Line
        label={t("dash.gave")}
        paise={totals.gavePaise}
        className="text-owed"
        icon={<ArrowUpRightIcon size={14} />}
      />
      <Line
        label={t("dash.expense")}
        paise={totals.expensePaise}
        className="text-ink"
        icon={<ReceiptIcon size={14} />}
      />
    </Card>
  );
}

function Line({
  label,
  paise,
  className,
  icon,
}: {
  label: string;
  paise: Paise;
  className: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-2 text-sm">
      <span className={`flex items-center gap-1 ${className}`}>
        {icon}
        <span className="text-ink-muted">{label}</span>
      </span>
      <Amount paise={paise} className={`font-semibold ${className}`} />
    </div>
  );
}

function Section({
  title,
  link,
  children,
}: {
  title: string;
  link?: { href: string; label: string };
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-xl font-semibold">{title}</h2>
        {link && (
          <Link
            href={link.href}
            className="min-h-11 content-center text-sm font-semibold text-brand"
          >
            {link.label}
          </Link>
        )}
      </div>
      <Card className="overflow-hidden">{children}</Card>
    </section>
  );
}
