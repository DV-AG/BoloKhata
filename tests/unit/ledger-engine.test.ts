/**
 * Parity tests: the same scenarios as supabase/tests/10_ledger_integrity.test.sql,
 * run against the TypeScript engine used by demo mode.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { addDays } from "@/lib/domain/dates";
import {
  activeEntries,
  cancelPendingAction,
  commitPendingAction,
  createParty,
  createPendingAction,
  emptyLedgerState,
  entryHistory,
  partyBalances,
  reminderOverview,
  updateParty,
  type EngineEnv,
  type LedgerState,
} from "@/lib/domain/ledger-engine";
import { LedgerError } from "@/lib/domain/validation";
import type { ActionInput } from "@/lib/domain/types";

const TODAY = "2026-11-30";
let seq = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`;
const env = (minutesLater = 0): EngineEnv => ({
  now: new Date(Date.parse("2026-11-30T06:00:00Z") + minutesLater * 60_000),
  today: TODAY,
  newId: uuid,
});

function expectCode(fn: () => unknown, code: string) {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(LedgerError);
    expect((e as LedgerError).code).toBe(code);
    return;
  }
  throw new Error(`expected LedgerError ${code}`);
}

let s: LedgerState;
let ramesh: string;
let sita: string;

function propose(input: Omit<ActionInput, "source"> & { source?: ActionInput["source"] }) {
  const r = createPendingAction(s, { source: "voice", ...input }, env());
  s = r.state;
  return r.action.id;
}
function commit(id: string, minutesLater = 0) {
  const r = commitPendingAction(s, id, env(minutesLater));
  s = r.state;
  return r.result;
}
const balance = (id: string) => partyBalances(s).find((b) => b.partyId === id)!.balancePaise;

beforeEach(() => {
  seq = 0;
  s = emptyLedgerState();
  let r = createParty(s, { name: "  Ramesh   Kumar " }, env());
  s = r.state;
  ramesh = r.party.id;
  r = createParty(s, { name: "Sita", phone: "98765 43210" }, env());
  s = r.state;
  sita = r.party.id;
});

describe("customers", () => {
  it("trims names and normalises Indian phone numbers", () => {
    expect(s.parties[0]!.name).toBe("Ramesh Kumar");
    expect(s.parties[1]!.phone).toBe("+919876543210");
  });
  it("rejects bad customer details", () => {
    expectCode(() => createParty(s, { name: "   " }, env()), "invalid_payload");
    expectCode(() => createParty(s, { name: "X", phone: "12" }, env()), "invalid_payload");
  });
  it("archived customers cannot receive new entries", () => {
    s = updateParty(s, sita, { name: "Sita", archived: true }, env()).state;
    expectCode(
      () =>
        propose({
          intent: "record_got",
          payload: { party_id: sita, amount_paise: 100, entry_date: TODAY },
        }),
      "party_not_found",
    );
  });
});

describe("validation at creation (mirrors create_pending_action)", () => {
  const body = () => ({ party_id: ramesh, entry_date: TODAY });
  it.each([
    [0, "invalid_amount"],
    [-5, "invalid_amount"],
    [10.5, "invalid_amount"],
    [1_000_000_001, "invalid_amount"],
    ["100", "invalid_amount"],
  ])("amount %s -> %s", (amount, code) => {
    expectCode(
      () => propose({ intent: "record_gave", payload: { ...body(), amount_paise: amount } }),
      code,
    );
  });
  it("rejects future and impossible dates", () => {
    expectCode(
      () =>
        propose({
          intent: "record_got",
          payload: { party_id: ramesh, amount_paise: 100, entry_date: addDays(TODAY, 1) },
        }),
      "invalid_date",
    );
    expectCode(
      () =>
        propose({
          intent: "record_got",
          payload: { party_id: ramesh, amount_paise: 100, entry_date: "2026-02-30" },
        }),
      "invalid_date",
    );
  });
  it("rejects due dates on payments, unknown fields, both party refs", () => {
    expectCode(
      () =>
        propose({
          intent: "record_got",
          payload: { ...body(), amount_paise: 100, due_date: addDays(TODAY, 3) },
        }),
      "invalid_payload",
    );
    expectCode(
      () =>
        propose({ intent: "record_gave", payload: { ...body(), amount_paise: 100, user_id: "x" } }),
      "invalid_payload",
    );
    expectCode(
      () =>
        propose({
          intent: "record_got",
          payload: { ...body(), new_party_name: "X", amount_paise: 100 },
        }),
      "invalid_payload",
    );
  });
  it("rejects unknown customers, categories and intents", () => {
    expectCode(
      () =>
        propose({
          intent: "record_got",
          payload: { party_id: uuid(), amount_paise: 100, entry_date: TODAY },
        }),
      "party_not_found",
    );
    expectCode(
      () =>
        propose({
          intent: "record_expense",
          payload: { amount_paise: 100, entry_date: TODAY, category: "gold" },
        }),
      "invalid_payload",
    );
    expectCode(
      () => propose({ intent: "delete_everything" as never, payload: {} }),
      "invalid_intent",
    );
  });
});

describe("commit", () => {
  it("writes nothing before confirmation, then commits once (idempotent)", () => {
    const id = propose({
      intent: "record_gave",
      payload: {
        party_id: ramesh,
        amount_paise: 100000,
        entry_date: TODAY,
        due_date: addDays(TODAY, 7),
        note: "cement",
      },
    });
    expect(s.entries).toHaveLength(0);
    expect(commit(id).status).toBe("committed");
    expect(commit(id).idempotent_replay).toBe(true);
    expect(s.entries).toHaveLength(1);
    expect(balance(ramesh)).toBe(100000);
    expect(reminderOverview(s, TODAY)[0]!.state).toBe("upcoming");
  });

  it("partial and full payments update balance and reminder", () => {
    commit(
      propose({
        intent: "record_gave",
        payload: {
          party_id: ramesh,
          amount_paise: 100000,
          entry_date: TODAY,
          due_date: addDays(TODAY, 7),
        },
      }),
    );
    commit(
      propose({
        intent: "record_got",
        payload: { party_id: ramesh, amount_paise: 40000, entry_date: TODAY, payment_mode: "upi" },
      }),
    );
    expect(balance(ramesh)).toBe(60000);
    expect(reminderOverview(s, TODAY)[0]).toMatchObject({
      outstandingPaise: 60000,
      state: "upcoming",
    });
    const got2 = commit(
      propose({
        intent: "record_got",
        payload: { party_id: ramesh, amount_paise: 60000, entry_date: TODAY },
      }),
    );
    expect(balance(ramesh)).toBe(0);
    expect(reminderOverview(s, TODAY)[0]!.state).toBe("settled");

    // Reversing a payment restores the balance and re-opens the reminder.
    commit(
      propose({ intent: "reverse_entry", payload: { entry_id: got2.entry_id!, reason: "galat" } }),
    );
    expect(balance(ramesh)).toBe(60000);
    expect(reminderOverview(s, TODAY)[0]!.state).toBe("upcoming");
    expect(s.entries.find((e) => e.id === got2.entry_id)).toBeDefined();
  });

  it("an entry cannot be reversed twice, a reversal cannot be reversed", () => {
    const r = commit(
      propose({
        intent: "record_got",
        payload: { party_id: ramesh, amount_paise: 500, entry_date: TODAY },
      }),
    );
    const rev1 = propose({ intent: "reverse_entry", payload: { entry_id: r.entry_id! } });
    const rev2 = propose({ intent: "reverse_entry", payload: { entry_id: r.entry_id! } });
    const done = commit(rev1);
    expectCode(() => commit(rev2), "already_reversed");
    expectCode(
      () => propose({ intent: "reverse_entry", payload: { entry_id: done.reversal_id! } }),
      "not_reversible",
    );
    expectCode(
      () => propose({ intent: "reverse_entry", payload: { entry_id: uuid() } }),
      "entry_not_found",
    );
  });

  it("correction = reversal + replacement, atomically", () => {
    const got = commit(
      propose({
        intent: "record_got",
        payload: { party_id: ramesh, amount_paise: 40000, entry_date: TODAY },
      }),
    );
    const corr = propose({
      intent: "correct_entry",
      payload: {
        entry_id: got.entry_id!,
        reason: "amount galat tha",
        replacement: { kind: "got", party_id: sita, amount_paise: 45000, entry_date: TODAY },
      },
    });
    const result = commit(corr);
    expect(result.reversal_id).toBeDefined();
    expect(balance(ramesh)).toBe(0);
    expect(balance(sita)).toBe(-45000);
    expect(s.entries.filter((e) => e.pendingActionId === corr)).toHaveLength(2);
  });

  it("a stale correction fails with no partial writes", () => {
    const gave = commit(
      propose({
        intent: "record_gave",
        payload: { party_id: ramesh, amount_paise: 100000, entry_date: TODAY },
      }),
    );
    const corr = propose({
      intent: "correct_entry",
      payload: {
        entry_id: gave.entry_id!,
        replacement: { kind: "gave", party_id: ramesh, amount_paise: 120000, entry_date: TODAY },
      },
    });
    commit(propose({ intent: "reverse_entry", payload: { entry_id: gave.entry_id! } }));
    const before = s;
    expectCode(() => commit(corr), "already_reversed");
    expect(s).toBe(before);
    expect(s.pendingActions.find((a) => a.id === corr)!.status).toBe("pending");

    s = cancelPendingAction(s, corr).state;
    expectCode(() => commit(corr), "action_not_pending");
  });

  it("expenses have no customer; new customers are created atomically", () => {
    const exp = commit(
      propose({
        intent: "record_expense",
        payload: { amount_paise: 25000, entry_date: TODAY, category: "transport", note: "auto" },
      }),
    );
    expect(s.entries.find((e) => e.id === exp.entry_id)!.partyId).toBeNull();
    const id = propose({
      intent: "record_gave",
      payload: { new_party_name: " Gupta ji ", amount_paise: 5000, entry_date: TODAY },
    });
    expect(s.parties.some((p) => p.name === "Gupta ji")).toBe(false);
    commit(id);
    const gupta = partyBalances(s).find((b) => b.name === "Gupta ji")!;
    expect(gupta.balancePaise).toBe(5000);
  });

  it("expired actions are not committed", () => {
    const id = propose({
      intent: "record_got",
      payload: { party_id: sita, amount_paise: 100, entry_date: TODAY },
    });
    expect(commit(id, 11).status).toBe("expired");
    expect(s.pendingActions.find((a) => a.id === id)!.status).toBe("expired");
    expect(s.entries).toHaveLength(0);
  });

  it("set_due_date replaces the active reminder", () => {
    commit(
      propose({
        intent: "record_gave",
        payload: {
          party_id: ramesh,
          amount_paise: 1000,
          entry_date: TODAY,
          due_date: addDays(TODAY, 2),
        },
      }),
    );
    commit(propose({ intent: "set_due_date", payload: { party_id: ramesh, due_date: TODAY } }));
    const active = reminderOverview(s, TODAY).filter((r) => r.status === "active");
    expect(active).toHaveLength(1);
    expect(active[0]!.state).toBe("due_today");
  });
});

describe("derived views", () => {
  it("history marks reversed entries and reversal rows", () => {
    const got = commit(
      propose({
        intent: "record_got",
        payload: { party_id: ramesh, amount_paise: 300, entry_date: addDays(TODAY, -1) },
      }),
    );
    commit(propose({ intent: "reverse_entry", payload: { entry_id: got.entry_id! } }));
    const h = entryHistory(s);
    expect(h[0]!.kind).toBe("reversal");
    expect(h[0]!.reversesKind).toBe("got");
    expect(h[1]!.reversedByEntryId).toBe(h[0]!.id);
    expect(activeEntries(s)).toHaveLength(0);
  });
});
