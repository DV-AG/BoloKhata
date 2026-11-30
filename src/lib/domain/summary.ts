/**
 * Dashboard summary, computed deterministically from balances, entries and
 * reminders. Shared by real mode (data from Postgres views) and demo mode
 * (data from the ledger engine).
 */
import { addDays, startOfMonth } from "./dates";
import { toPaise, type Paise } from "./money";
import type { EntryView, IsoDate, PartyBalance, ReminderView } from "./types";

export interface DashboardSummary {
  today: IsoDate;
  /** Sum of positive balances: total customers owe the user ("lena hai"). */
  toCollectPaise: Paise;
  /** Sum of advances (negative balances) held by the user. */
  advancePaise: Paise;
  customersOwing: number;
  customerCount: number;
  todayTotals: { gavePaise: Paise; gotPaise: Paise; expensePaise: Paise };
  monthTotals: { gavePaise: Paise; gotPaise: Paise; expensePaise: Paise };
  topOwing: PartyBalance[];
  /** Active reminders that are overdue, due today, or due within 7 days. */
  dueReminders: ReminderView[];
  recent: EntryView[];
}

function isCounted(e: EntryView): boolean {
  return e.kind !== "reversal" && e.reversedByEntryId === null;
}

function totals(entries: EntryView[]) {
  let gave = 0;
  let got = 0;
  let expense = 0;
  for (const e of entries) {
    if (e.kind === "gave") gave += e.amountPaise;
    else if (e.kind === "got") got += e.amountPaise;
    else if (e.kind === "expense") expense += e.amountPaise;
  }
  return { gavePaise: toPaise(gave), gotPaise: toPaise(got), expensePaise: toPaise(expense) };
}

const REMINDER_ORDER: Record<ReminderView["state"], number> = {
  overdue: 0,
  due_today: 1,
  upcoming: 2,
  settled: 3,
  dismissed: 4,
};

export function computeDashboard(
  balances: PartyBalance[],
  entries: EntryView[],
  reminders: ReminderView[],
  today: IsoDate,
): DashboardSummary {
  const live = balances.filter((b) => b.archivedAt === null);
  const counted = entries.filter(isCounted);
  const monthStart = startOfMonth(today);
  const weekAhead = addDays(today, 7);

  return {
    today,
    toCollectPaise: toPaise(live.reduce((s, b) => s + Math.max(b.balancePaise, 0), 0)),
    advancePaise: toPaise(live.reduce((s, b) => s + Math.max(-b.balancePaise, 0), 0)),
    customersOwing: live.filter((b) => b.balancePaise > 0).length,
    customerCount: live.length,
    todayTotals: totals(counted.filter((e) => e.entryDate === today)),
    monthTotals: totals(counted.filter((e) => e.entryDate >= monthStart && e.entryDate <= today)),
    topOwing: live
      .filter((b) => b.balancePaise > 0)
      .sort((a, b) => b.balancePaise - a.balancePaise || a.name.localeCompare(b.name))
      .slice(0, 5),
    dueReminders: reminders
      .filter(
        (r) =>
          r.state === "overdue" ||
          r.state === "due_today" ||
          (r.state === "upcoming" && r.dueDate <= weekAhead),
      )
      .sort(
        (a, b) =>
          REMINDER_ORDER[a.state] - REMINDER_ORDER[b.state] || (a.dueDate < b.dueDate ? -1 : 1),
      )
      .slice(0, 5),
    recent: entries.slice(0, 5),
  };
}
