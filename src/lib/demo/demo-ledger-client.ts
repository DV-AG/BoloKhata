/**
 * DEMO MODE ledger client: everything runs in the visitor's browser on sample
 * data. Same interface and same rules as real mode (via the ledger engine),
 * but nothing is sent to a server and nothing is shared between visitors.
 */
import { todayIst } from "@/lib/domain/dates";
import {
  cancelPendingAction,
  commitPendingAction,
  createParty,
  createPendingAction,
  entryHistory,
  partyBalances,
  reminderOverview,
  updateParty,
  type EngineEnv,
} from "@/lib/domain/ledger-engine";
import { computeDashboard } from "@/lib/domain/summary";
import { LedgerError } from "@/lib/domain/validation";
import type { LedgerClient, PartyDetail } from "@/lib/ledger/contracts";
import { ClientError } from "@/lib/client/client-error";
import { buildDemoSeed } from "./seed";
import { clearDemo, loadDemo, saveDemo, type StoredDemo } from "./storage";

export interface DemoLedgerClient extends LedgerClient {
  reset(): void;
}

interface Options {
  storage: Storage | null;
  now?: () => Date;
  newId?: () => string;
}

function wrap<T>(fn: () => T): Promise<T> {
  try {
    return Promise.resolve(fn());
  } catch (e) {
    if (e instanceof LedgerError) return Promise.reject(new ClientError(e.code, e.message));
    return Promise.reject(e);
  }
}

export function createDemoLedgerClient({
  storage,
  now = () => new Date(),
  newId = () => crypto.randomUUID(),
}: Options): DemoLedgerClient {
  const fresh = (): StoredDemo => {
    const today = todayIst(now());
    return { version: 1, seededOn: today, state: buildDemoSeed(today, newId) };
  };
  let data: StoredDemo = loadDemo(storage) ?? fresh();
  saveDemo(storage, data);

  const env = (): EngineEnv => {
    const n = now();
    return { now: n, today: todayIst(n), newId };
  };
  const commit = (state: StoredDemo["state"]) => {
    data = { ...data, state };
    saveDemo(storage, data);
  };
  const s = () => data.state;

  return {
    mode: "demo",
    reset() {
      clearDemo(storage);
      data = fresh();
      saveDemo(storage, data);
    },
    getDashboard: () =>
      wrap(() =>
        computeDashboard(
          partyBalances(s()),
          entryHistory(s()),
          reminderOverview(s(), env().today).filter((r) => r.status === "active"),
          env().today,
        ),
      ),
    listBalances: (o) =>
      wrap(() =>
        partyBalances(s())
          .filter((b) => o?.includeArchived || b.archivedAt === null)
          .sort((a, b) => a.name.localeCompare(b.name)),
      ),
    getPartyDetail: (id) =>
      wrap((): PartyDetail => {
        const party = s().parties.find((p) => p.id === id);
        const balance = partyBalances(s()).find((b) => b.partyId === id);
        if (!party || !balance) throw new LedgerError("party_not_found", "customer not found");
        return {
          party,
          balance,
          entries: entryHistory(s()).filter((e) => e.partyId === id),
          reminder:
            reminderOverview(s(), env().today).find(
              (r) => r.partyId === id && r.status === "active",
            ) ?? null,
        };
      }),
    listEntries: (o) =>
      wrap(() => entryHistory(s()).filter((e) => !o?.partyId || e.partyId === o.partyId)),
    createParty: (input) =>
      wrap(() => {
        const r = createParty(s(), input, env());
        commit(r.state);
        return r.party;
      }),
    updateParty: (id, input) =>
      wrap(() => {
        const r = updateParty(s(), id, input, env());
        commit(r.state);
        return r.party;
      }),
    proposeAction: (input) =>
      wrap(() => {
        const e = env();
        const r = createPendingAction(s(), input, e);
        commit(r.state);
        const p = r.action.payload;
        const nameOf = (id: unknown) =>
          typeof id === "string" ? (s().parties.find((x) => x.id === id)?.name ?? null) : null;
        const replacement = p.replacement as Record<string, unknown> | undefined;
        return {
          action: r.action,
          context: {
            partyName: nameOf(p.party_id),
            entry:
              typeof p.entry_id === "string"
                ? (entryHistory(s()).find((x) => x.id === p.entry_id) ?? null)
                : null,
            replacementPartyName: nameOf(replacement?.party_id),
          },
          today: e.today,
        };
      }),
    confirmAction: (id) =>
      wrap(() => {
        const r = commitPendingAction(s(), id, env());
        commit(r.state);
        return r.result;
      }),
    cancelAction: (id) =>
      wrap(() => {
        const r = cancelPendingAction(s(), id);
        commit(r.state);
        return r.result;
      }),
  };
}
