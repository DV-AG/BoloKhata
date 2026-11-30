import { describe, expect, it } from "vitest";
import { toPaise } from "@/lib/domain/money";
import type { EntryView, PartyBalance } from "@/lib/domain/types";
import {
  applyOption,
  EMPTY_CONTEXT,
  planTurn,
  type ConversationContext,
  type Plan,
  type PlannerData,
} from "@/lib/nlu/planner";
import { resolveParty, scoreName } from "@/lib/nlu/resolve";
import { interpretRules } from "@/lib/nlu/rules";

const TODAY = "2026-11-30";
const bal = (id: string, name: string, balance = 0): PartyBalance => ({
  partyId: id,
  name,
  phone: null,
  notes: null,
  archivedAt: null,
  totalGavePaise: toPaise(Math.max(balance, 0)),
  totalGotPaise: toPaise(0),
  balancePaise: toPaise(balance),
  lastEntryDate: null,
  entryCount: 0,
});
const PARTIES = [
  bal("p-ramesh", "Ramesh Kumar", 230000),
  bal("p-sunita", "Sunita Devi", 300000),
  bal("p-gupta", "Gupta Hardware", 1250000),
  bal("p-irfan", "Mohammed Irfan", 0),
  bal("p-raju1", "Raju Sharma", 100),
  bal("p-raju2", "Raju Verma", 100),
];
const data = (recent: EntryView[] = []): PlannerData => ({
  parties: PARTIES,
  recent,
  today: TODAY,
  now: new Date("2026-11-30T06:00:00Z"),
});
const plan = (text: string, ctx: ConversationContext = EMPTY_CONTEXT, d = data()) =>
  planTurn(interpretRules(text, TODAY), ctx, d, text);
const ctxFrom = (p: Plan): ConversationContext =>
  p.type === "clarify"
    ? { pending: null, clarify: { slot: p.slot, draft: p.draft, attempts: p.attempts } }
    : p.type === "propose"
      ? { pending: { actionId: "a1", intent: p.input.intent, draft: p.draft }, clarify: null }
      : EMPTY_CONTEXT;

describe("customer resolution", () => {
  it("matches across scripts and partial names", () => {
    expect(resolveParty("Ramesh", PARTIES)).toMatchObject({
      type: "match",
      party: { partyId: "p-ramesh" },
    });
    expect(resolveParty("रमेश", PARTIES)).toMatchObject({
      type: "match",
      party: { partyId: "p-ramesh" },
    });
    expect(resolveParty("Irfan bhai", PARTIES)).toMatchObject({
      type: "match",
      party: { partyId: "p-irfan" },
    });
    expect(resolveParty("इरफ़ान", PARTIES)).toMatchObject({
      type: "match",
      party: { partyId: "p-irfan" },
    });
  });
  it("asks when two customers share a name", () => {
    const r = resolveParty("Raju", PARTIES);
    expect(r.type).toBe("ambiguous");
  });
  it("treats unknown names as new customers", () => {
    expect(resolveParty("kamla aunty", PARTIES)).toEqual({ type: "new", name: "Kamla Aunty" });
    expect(scoreName("Suresh", "Ramesh Kumar")).toBeLessThan(0.82);
  });
});

describe("planner", () => {
  it("proposes a complete credit entry", () => {
    const p = plan("Ramesh ko dhai hazaar udhaar diye 7 din mein dega");
    expect(p).toMatchObject({
      type: "propose",
      input: {
        intent: "record_gave",
        source: "voice",
        payload: {
          party_id: "p-ramesh",
          amount_paise: 250000,
          entry_date: TODAY,
          due_date: "2026-12-07",
        },
      },
    });
  });

  it("creates new customers atomically through the draft", () => {
    const p = plan("Kamla aunty ko 300 udhaar diye");
    expect(p).toMatchObject({
      type: "propose",
      input: { payload: { new_party_name: "Kamla Aunty" } },
    });
  });

  it("asks direction, then completes with the answer (voice or tap)", () => {
    const p1 = plan("Ramesh 500");
    expect(p1).toMatchObject({ type: "clarify", slot: "direction" });
    expect(plan("mile", ctxFrom(p1))).toMatchObject({
      type: "propose",
      input: { intent: "record_got" },
    });
    expect(applyOption(ctxFrom(p1), "gave", data())).toMatchObject({
      type: "propose",
      input: { intent: "record_gave" },
    });
  });

  it("asks for a missing amount and a missing customer", () => {
    const p1 = plan("Ramesh ko udhaar diye");
    expect(p1).toMatchObject({ type: "clarify", slot: "amount" });
    expect(plan("dedh sau", ctxFrom(p1))).toMatchObject({
      type: "propose",
      input: { payload: { amount_paise: 15000 } },
    });
    const p2 = plan("500 udhaar diye");
    expect(p2).toMatchObject({ type: "clarify", slot: "party" });
    expect(plan("Sunita", ctxFrom(p2))).toMatchObject({
      type: "propose",
      input: { payload: { party_id: "p-sunita" } },
    });
  });

  it("asks which Raju, offering a new customer too", () => {
    const p = plan("Raju ko 200 udhaar diye");
    expect(p.type).toBe("clarify");
    if (p.type !== "clarify") return;
    expect(p.options.map((o) => o.value)).toEqual(
      expect.arrayContaining(["p-raju1", "p-raju2", "new:Raju"]),
    );
    expect(applyOption(ctxFrom(p), "p-raju2", data())).toMatchObject({
      input: { payload: { party_id: "p-raju2" } },
    });
  });

  it("asks which 'kal' when the tense is unclear", () => {
    const p = plan("Ramesh ko kal 500 udhaar");
    expect(p).toMatchObject({ type: "clarify", slot: "date" });
    expect(applyOption(ctxFrom(p), "past", data())).toMatchObject({
      input: { payload: { entry_date: "2026-11-29" } },
    });
    expect(plan("beeta hua", ctxFrom(p))).toMatchObject({
      input: { payload: { entry_date: "2026-11-29" } },
    });
    expect(plan("aane wala", ctxFrom(p))).toMatchObject({
      input: { payload: { due_date: "2026-12-01" } },
    });
  });

  it("asks the expense category when missing", () => {
    const p = plan("kharcha 500");
    expect(p).toMatchObject({ type: "clarify", slot: "category" });
    expect(plan("bijli", ctxFrom(p))).toMatchObject({
      input: { payload: { category: "electricity" } },
    });
  });

  it("gives up after three failed answers and suggests the form", () => {
    let p = plan("Ramesh ko udhaar diye");
    p = plan("pata nahi", ctxFrom(p));
    p = plan("hmm", ctxFrom(p));
    p = plan("kya", ctxFrom(p));
    expect(p).toMatchObject({ type: "say", say: { key: "voice.useForm" }, suggestForm: true });
  });

  it("handles yes / no / spoken corrections while a draft is pending", () => {
    const p = plan("Ramesh ko 500 udhaar diye");
    const ctx = ctxFrom(p);
    expect(plan("haan", ctx)).toEqual({ type: "confirm" });
    expect(plan("nahi", ctx)).toEqual({ type: "cancel" });
    expect(plan("500 nahi 600", ctx)).toMatchObject({
      type: "propose",
      replaces: "a1",
      input: { intent: "record_gave", payload: { amount_paise: 60000, party_id: "p-ramesh" } },
    });
    expect(plan("nahi, Sunita ko", ctx)).toMatchObject({
      input: { payload: { party_id: "p-sunita", amount_paise: 50000 } },
    });
    expect(plan("mile the", ctx)).toMatchObject({ input: { intent: "record_got" } });
    expect(plan("kuch aur", ctx)).toMatchObject({ type: "say", say: { key: "voice.confirmHint" } });
  });

  it("warns about large amounts, overpayment and duplicates", () => {
    const big = plan("Gupta ko 75000 udhaar diye");
    expect(big.type === "propose" && big.warnings.map((w) => w.key)).toContain("voice.warnLarge");
    const over = plan("Ramesh se 5000 mile");
    expect(over.type === "propose" && over.warnings.map((w) => w.key)).toContain(
      "voice.warnOverpay",
    );
    const recent = [
      {
        id: "e1",
        partyId: "p-ramesh",
        kind: "gave",
        amountPaise: toPaise(50000),
        entryDate: TODAY,
        category: null,
        note: null,
        paymentMode: null,
        source: "voice",
        pendingActionId: null,
        reversesEntryId: null,
        createdAt: "2026-11-30T05:55:00Z",
        partyName: "Ramesh Kumar",
        reversedByEntryId: null,
        reversesKind: null,
        reversesCategory: null,
      } satisfies EntryView,
    ];
    const dup = plan("Ramesh ko 500 udhaar diye", EMPTY_CONTEXT, data(recent));
    expect(dup.type === "propose" && dup.warnings.map((w) => w.key)).toContain(
      "voice.warnDuplicate",
    );
    // undo targets the latest active entry
    expect(plan("pichhli entry hatao", EMPTY_CONTEXT, data(recent))).toMatchObject({
      input: { intent: "reverse_entry", payload: { entry_id: "e1" } },
    });
  });

  it("sets due dates for existing customers only", () => {
    expect(plan("Sunita 15 tareekh tak degi")).toMatchObject({
      input: { intent: "set_due_date", payload: { party_id: "p-sunita", due_date: "2026-12-15" } },
    });
    expect(plan("Suresh 15 tareekh tak dega")).toMatchObject({
      type: "say",
      say: { key: "voice.partyNotFound" },
    });
  });

  it("answers out-of-scope requests honestly", () => {
    expect(plan("Ramesh ka kitna baaki hai")).toMatchObject({ say: { key: "voice.queryLater" } });
    expect(plan("maine Ramesh se 5000 udhaar liya")).toMatchObject({
      say: { key: "voice.payable" },
    });
    expect(plan("haan")).toMatchObject({ say: { key: "voice.nothingPending" } });
    expect(plan("asdf qwerty")).toMatchObject({ say: { key: "voice.notUnderstood" } });
    expect(plan("pichhli entry hatao")).toMatchObject({ say: { key: "voice.nothingToUndo" } });
  });
});
