/**
 * Data contracts shared by the real-mode API, the demo store and the UI.
 * Both implementations of `LedgerClient` return exactly these shapes.
 */
import type { DashboardSummary } from "@/lib/domain/summary";
import type {
  ActionInput,
  CommitResult,
  EntryView,
  Party,
  PartyBalance,
  PendingAction,
  ReminderView,
} from "@/lib/domain/types";
import type { PartyInput } from "@/lib/domain/validation";
import type { DescribeContext } from "@/lib/i18n/describe";

export interface PartyDetail {
  party: Party;
  balance: PartyBalance;
  entries: EntryView[];
  reminder: ReminderView | null;
}

export interface ProposedAction {
  action: PendingAction;
  /** Database context used to read the action back (customer names, entry). */
  context: DescribeContext;
  /** IST date the server used for validation; used for relative date labels. */
  today: string;
}

export type CancelResult = { status: "cancelled"; action_id: string };

export interface LedgerClient {
  readonly mode: "real" | "demo";
  getDashboard(): Promise<DashboardSummary>;
  listBalances(options?: { includeArchived?: boolean }): Promise<PartyBalance[]>;
  getPartyDetail(id: string): Promise<PartyDetail>;
  listEntries(options?: { partyId?: string }): Promise<EntryView[]>;
  createParty(input: PartyInput): Promise<Party>;
  updateParty(id: string, input: PartyInput & { archived?: boolean }): Promise<Party>;
  proposeAction(input: ActionInput): Promise<ProposedAction>;
  confirmAction(id: string): Promise<CommitResult>;
  cancelAction(id: string): Promise<CancelResult>;
}

export type { ActionInput, CommitResult, DashboardSummary, PartyInput };
