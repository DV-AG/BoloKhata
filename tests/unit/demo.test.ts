import { describe, expect, it } from "vitest";
import { createDemoLedgerClient } from "@/lib/demo/demo-ledger-client";
import { buildDemoSeed } from "@/lib/demo/seed";
import { DEMO_STORAGE_KEY, loadDemo } from "@/lib/demo/storage";
import { partyBalances, reminderOverview } from "@/lib/domain/ledger-engine";
import { ClientError } from "@/lib/client/client-error";

let n = 0;
const newId = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const NOW = () => new Date("2026-11-30T06:00:00Z");

class MemoryStorage {
  map = new Map<string, string>();
  getItem(k: string) {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.map.set(k, v);
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
}
const storage = () => new MemoryStorage() as unknown as Storage;

describe("demo seed", () => {
  it("builds a realistic, rule-abiding ledger", () => {
    const s = buildDemoSeed("2026-11-30", newId);
    const byName = Object.fromEntries(partyBalances(s).map((b) => [b.name, b.balancePaise]));
    expect(byName).toMatchObject({
      "Ramesh Kumar": 230000,
      "Sunita Devi": 300000,
      "Mohammed Irfan": 0,
      "Pooja Sharma": -50000,
      "Gupta Hardware": 1250000,
      "Anil Tailor": 65000,
    });
    const states = Object.fromEntries(
      reminderOverview(s, "2026-11-30").map((r) => [r.partyName, r.state]),
    );
    expect(states).toEqual({
      "Ramesh Kumar": "overdue",
      "Sunita Devi": "upcoming",
      "Gupta Hardware": "due_today",
    });
    expect(s.entries.some((e) => e.kind === "reversal")).toBe(true);
  });
});

describe("demo client", () => {
  it("persists to storage and survives reload", async () => {
    const st = storage();
    const c = createDemoLedgerClient({ storage: st, now: NOW, newId });
    const { action } = await c.proposeAction({
      intent: "record_expense",
      payload: { amount_paise: 999, entry_date: "2026-11-30", category: "other" },
      source: "manual",
    });
    await c.confirmAction(action.id);
    const again = createDemoLedgerClient({ storage: st, now: NOW, newId });
    const entries = await again.listEntries();
    expect(entries.some((e) => e.amountPaise === 999)).toBe(true);
  });

  it("re-seeds when storage holds invalid data", () => {
    const st = storage();
    st.setItem(DEMO_STORAGE_KEY, JSON.stringify({ version: 1, state: { hacked: true } }));
    expect(loadDemo(st)).toBeNull();
    createDemoLedgerClient({ storage: st, now: NOW, newId });
    expect(loadDemo(st)?.state.parties.length).toBeGreaterThan(0);
  });

  it("works without storage and rejects invalid actions with codes", async () => {
    const c = createDemoLedgerClient({ storage: null, now: NOW, newId });
    await expect(
      c.proposeAction({
        intent: "record_got",
        payload: { new_party_name: "X", amount_paise: 0, entry_date: "2026-11-30" },
        source: "manual",
      }),
    ).rejects.toMatchObject({ code: "invalid_amount" });
    await expect(c.getPartyDetail("nope")).rejects.toBeInstanceOf(ClientError);
  });

  it("dashboard reflects the seed and reset restores it", async () => {
    const c = createDemoLedgerClient({ storage: storage(), now: NOW, newId });
    const d = await c.getDashboard();
    expect(d.toCollectPaise).toBe(230000 + 300000 + 1250000 + 65000);
    expect(d.todayTotals.gotPaise).toBe(120000);
    const balances = await c.listBalances();
    await c.updateParty(balances[0]!.partyId, { name: balances[0]!.name, archived: true });
    expect((await c.listBalances()).length).toBe(balances.length - 1);
    c.reset();
    expect((await c.listBalances()).length).toBe(balances.length);
  });

  it("proposals carry read-back context", async () => {
    const c = createDemoLedgerClient({ storage: null, now: NOW, newId });
    const [first] = await c.listEntries();
    const p = await c.proposeAction({
      intent: "reverse_entry",
      payload: { entry_id: first!.id },
      source: "manual",
    });
    expect(p.context.entry?.id).toBe(first!.id);
    expect(p.today).toBe("2026-11-30");
    await c.cancelAction(p.action.id);
    await expect(c.confirmAction(p.action.id)).rejects.toMatchObject({
      code: "action_not_pending",
    });
  });
});
