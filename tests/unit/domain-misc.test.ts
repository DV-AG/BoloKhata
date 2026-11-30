import { describe, expect, it } from "vitest";
import { addDays, daysBetween, isIsoDate, startOfMonth, todayIst } from "@/lib/domain/dates";
import { computeDashboard } from "@/lib/domain/summary";
import { toPaise } from "@/lib/domain/money";
import type { EntryView, PartyBalance, ReminderView } from "@/lib/domain/types";
import {
  LedgerError,
  normalizePhone,
  validateAction,
  validatePartyInput,
} from "@/lib/domain/validation";
import { LANGUAGES, MESSAGES, translatorFor } from "@/lib/i18n/messages";
import { describeAction, formatDate } from "@/lib/i18n/describe";

describe("dates (IST)", () => {
  it("computes today in IST across the UTC day boundary", () => {
    expect(todayIst(new Date("2026-11-30T18:29:00Z"))).toBe("2026-11-30");
    expect(todayIst(new Date("2026-11-30T18:31:00Z"))).toBe("2026-12-01");
  });
  it("validates and manipulates ISO dates", () => {
    expect(isIsoDate("2028-02-29")).toBe(true);
    expect(isIsoDate("2026-02-29")).toBe(false);
    expect(isIsoDate("2026-1-01")).toBe(false);
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(daysBetween("2026-11-30", "2026-12-07")).toBe(7);
    expect(startOfMonth("2026-11-30")).toBe("2026-11-01");
  });
});

describe("server-side shape validation (no lookup)", () => {
  const today = "2026-11-30";
  const id = "aaaaaaaa-0000-4000-8000-000000000001";
  it("accepts a well-formed payload", () => {
    expect(() =>
      validateAction(
        "record_gave",
        { party_id: id, amount_paise: 500, entry_date: today, due_date: "2026-12-07" },
        today,
      ),
    ).not.toThrow();
  });
  it("rejects malformed ids as party_not_found, like SQL", () => {
    expect(() =>
      validateAction("record_got", { party_id: "nope", amount_paise: 5, entry_date: today }, today),
    ).toThrow(LedgerError);
  });
  it("rejects notes over 280 characters", () => {
    expect(() =>
      validateAction(
        "record_expense",
        { amount_paise: 5, entry_date: today, category: "rent", note: "x".repeat(281) },
        today,
      ),
    ).toThrow(/note/);
  });
});

describe("customer input", () => {
  it.each([
    ["9876543210", "+919876543210"],
    ["098765 43210", "+919876543210"],
    ["91 98765-43210", "+919876543210"],
    ["+14155550100", "+14155550100"],
    ["123", null],
  ])("normalizePhone(%s) = %s", (input, out) => {
    expect(normalizePhone(input)).toBe(out);
  });
  it("collapses whitespace in names", () => {
    expect(validatePartyInput({ name: "  Gupta   ji " }).name).toBe("Gupta ji");
  });
});

describe("dashboard summary", () => {
  const b = (id: string, name: string, bal: number, archived = false): PartyBalance => ({
    partyId: id,
    name,
    phone: null,
    notes: null,
    archivedAt: archived ? "2026-11-01T00:00:00Z" : null,
    totalGavePaise: toPaise(Math.max(bal, 0)),
    totalGotPaise: toPaise(Math.max(-bal, 0)),
    balancePaise: toPaise(bal),
    lastEntryDate: null,
    entryCount: 1,
  });
  const e = (
    id: string,
    kind: EntryView["kind"],
    amount: number,
    date: string,
    reversedBy: string | null = null,
  ): EntryView => ({
    id,
    partyId: null,
    kind,
    amountPaise: toPaise(amount),
    entryDate: date,
    category: kind === "expense" ? "rent" : null,
    note: null,
    paymentMode: null,
    source: "manual",
    pendingActionId: null,
    reversesEntryId: null,
    createdAt: `${date}T10:00:00Z`,
    partyName: null,
    reversedByEntryId: reversedBy,
    reversesKind: null,
    reversesCategory: null,
  });

  it("sums only live balances and counted entries", () => {
    const today = "2026-11-30";
    const reminders: ReminderView[] = [
      {
        reminderId: "r1",
        partyId: "a",
        partyName: "A",
        partyPhone: null,
        dueDate: "2026-12-20",
        note: null,
        status: "active",
        whatsappLinkOpenedAt: null,
        outstandingPaise: toPaise(100),
        state: "upcoming",
      },
      {
        reminderId: "r2",
        partyId: "b",
        partyName: "B",
        partyPhone: null,
        dueDate: "2026-11-20",
        note: null,
        status: "active",
        whatsappLinkOpenedAt: null,
        outstandingPaise: toPaise(100),
        state: "overdue",
      },
    ];
    const s = computeDashboard(
      [b("a", "A", 5000), b("b", "B", 20000), b("c", "C", -3000), b("d", "D", 9999, true)],
      [
        e("1", "got", 700, today),
        e("2", "got", 900, today, "3"),
        e("3", "reversal", 900, today),
        e("4", "expense", 250, "2026-11-02"),
        e("5", "gave", 100, "2026-10-31"),
      ],
      reminders,
      today,
    );
    expect(s.toCollectPaise).toBe(25000);
    expect(s.advancePaise).toBe(3000);
    expect(s.customersOwing).toBe(2);
    expect(s.customerCount).toBe(3);
    expect(s.todayTotals).toEqual({ gavePaise: 0, gotPaise: 700, expensePaise: 0 });
    expect(s.monthTotals).toEqual({ gavePaise: 0, gotPaise: 700, expensePaise: 250 });
    expect(s.topOwing.map((x) => x.name)).toEqual(["B", "A"]);
    expect(s.dueReminders.map((r) => r.reminderId)).toEqual(["r2"]);
  });
});

describe("i18n", () => {
  it("every language defines every key with the same placeholders", () => {
    const keys = Object.keys(MESSAGES.hinglish);
    for (const lang of LANGUAGES) {
      expect(Object.keys(MESSAGES[lang]).sort()).toEqual([...keys].sort());
      for (const k of keys) {
        const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
        const key = k as keyof typeof MESSAGES.hinglish;
        expect(ph(MESSAGES[lang][key]), `${lang}:${k}`).toEqual(ph(MESSAGES.hinglish[key]));
      }
    }
  });

  it("formats relative and absolute dates", () => {
    const t = translatorFor("hinglish");
    expect(formatDate("2026-11-30", "hinglish", t, "2026-11-30")).toBe("Aaj");
    expect(formatDate("2026-12-07", "en", translatorFor("en"), "2026-11-30")).toBe("7 Dec");
    expect(formatDate("2025-12-07", "en", translatorFor("en"), "2026-11-30")).toBe("7 Dec 2025");
  });

  it("reads back an action from its payload, in each language", () => {
    const payload = {
      party_id: "x",
      amount_paise: 250000,
      entry_date: "2026-11-30",
      due_date: "2026-12-07",
    };
    const hing = describeAction(
      "record_gave",
      payload,
      { partyName: "Ramesh" },
      "hinglish",
      translatorFor("hinglish"),
      "2026-11-30",
    );
    expect(hing.sentence).toBe("Ramesh ko ₹2,500 udhaar diye");
    expect(hing.rows.map((r) => r.value)).toEqual(["Aaj", "7 Dec"]);
    expect(
      describeAction("record_gave", payload, { partyName: "रमेश" }, "hi", translatorFor("hi"))
        .sentence,
    ).toBe("रमेश को ₹2,500 उधार दिए");
    expect(
      describeAction(
        "record_expense",
        { amount_paise: 5000, entry_date: "2026-11-30", category: "rent" },
        {},
        "en",
        translatorFor("en"),
      ).sentence,
    ).toBe("Spent ₹50 on Rent");
  });
});

describe("formatPhone", () => {
  it("formats Indian mobile numbers", async () => {
    const { formatPhone } = await import("@/lib/domain/validation");
    expect(formatPhone("+919876543210")).toBe("+91 98765 43210");
    expect(formatPhone("+14155550100")).toBe("+14155550100");
  });
});
