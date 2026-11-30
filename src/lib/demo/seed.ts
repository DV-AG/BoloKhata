/**
 * Demo sample data, generated relative to "today" by replaying ordinary
 * confirmed actions through the ledger engine, so the seed obeys exactly
 * the same rules as user entries (and the tests prove it).
 */
import { addDays } from "@/lib/domain/dates";
import {
  createParty,
  emptyLedgerState,
  proposeAndCommit,
  type EngineEnv,
  type LedgerState,
} from "@/lib/domain/ledger-engine";
import type { ActionInput, IsoDate } from "@/lib/domain/types";

export function buildDemoSeed(today: IsoDate, newId: () => string): LedgerState {
  let s = emptyLedgerState();
  let minute = 0;
  /** Environment "as of" a given day (IST mid-morning), so dates validate naturally. */
  const on = (daysAgo: number): EngineEnv => {
    const day = addDays(today, -daysAgo);
    minute += 7;
    return {
      today: day,
      now: new Date(Date.parse(`${day}T04:30:00Z`) + minute * 60_000),
      newId,
    };
  };
  const party = (name: string, phone: string | null, notes: string | null, daysAgo: number) => {
    const r = createParty(s, { name, phone, notes }, on(daysAgo));
    s = r.state;
    return r.party.id;
  };
  const act = (
    daysAgo: number,
    input: Omit<ActionInput, "source">,
    source: ActionInput["source"] = "manual",
  ) => {
    const r = proposeAndCommit(s, { ...input, source }, on(daysAgo));
    s = r.state;
    return r.result;
  };
  const day = (daysAgo: number) => addDays(today, -daysAgo);

  const ramesh = party("Ramesh Kumar", "9876500011", "Roz ka grahak", 30);
  const sunita = party("Sunita Devi", "9876500022", null, 28);
  const irfan = party("Mohammed Irfan", "9876500033", null, 26);
  const pooja = party("Pooja Sharma", null, "Tuition wali didi", 20);
  const gupta = party("Gupta Hardware", "9876500055", null, 18);
  const anil = party("Anil Tailor", null, null, 3);

  act(25, {
    intent: "record_expense",
    payload: {
      amount_paise: 800000,
      entry_date: day(25),
      category: "rent",
      note: "Dukaan ka kiraya",
    },
  });
  act(20, {
    intent: "record_gave",
    payload: {
      party_id: ramesh,
      amount_paise: 245000,
      entry_date: day(20),
      note: "Mahine ka rashan",
      due_date: day(6),
    },
  });
  act(15, {
    intent: "record_gave",
    payload: {
      party_id: sunita,
      amount_paise: 500000,
      entry_date: day(15),
      due_date: addDays(today, 5),
    },
  });
  act(12, {
    intent: "record_gave",
    payload: {
      party_id: gupta,
      amount_paise: 1250000,
      entry_date: day(12),
      note: "Cement 10 bori",
      due_date: today,
    },
  });
  // A payment first recorded wrongly as ₹100, then corrected to ₹1,000.
  const wrong = act(10, {
    intent: "record_got",
    payload: { party_id: ramesh, amount_paise: 10000, entry_date: day(10), payment_mode: "upi" },
  });
  act(10, {
    intent: "correct_entry",
    payload: {
      entry_id: wrong.entry_id,
      reason: "Galat rakam likhi thi",
      replacement: {
        kind: "got",
        party_id: ramesh,
        amount_paise: 100000,
        entry_date: day(10),
        payment_mode: "upi",
      },
    },
  });
  act(9, {
    intent: "record_expense",
    payload: { amount_paise: 134000, entry_date: day(9), category: "electricity" },
  });
  act(8, {
    intent: "record_gave",
    payload: { party_id: irfan, amount_paise: 120000, entry_date: day(8) },
  });
  act(5, {
    intent: "record_got",
    payload: { party_id: sunita, amount_paise: 200000, entry_date: day(5), payment_mode: "cash" },
  });
  act(4, {
    intent: "record_expense",
    payload: {
      amount_paise: 1500000,
      entry_date: day(4),
      category: "stock",
      note: "Wholesale maal",
    },
  });
  act(3, {
    intent: "record_gave",
    payload: { party_id: ramesh, amount_paise: 85000, entry_date: day(3) },
  });
  act(2, {
    intent: "record_got",
    payload: {
      party_id: pooja,
      amount_paise: 50000,
      entry_date: day(2),
      note: "Advance diya",
      payment_mode: "upi",
    },
  });
  act(1, {
    intent: "record_expense",
    payload: { amount_paise: 25000, entry_date: day(1), category: "transport", note: "Auto" },
  });
  act(0, {
    intent: "record_got",
    payload: { party_id: irfan, amount_paise: 120000, entry_date: today, payment_mode: "upi" },
  });
  act(0, {
    intent: "record_gave",
    payload: { party_id: anil, amount_paise: 65000, entry_date: today, note: "Dhaaga aur button" },
  });
  act(0, {
    intent: "record_expense",
    payload: { amount_paise: 12000, entry_date: today, category: "food" },
  });

  // Seed history only needs committed entries; drop the drafts themselves.
  return { ...s, pendingActions: [] };
}
