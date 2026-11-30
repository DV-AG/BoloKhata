import "server-only";
/**
 * Real-mode data access. Every read and most writes run AS THE USER (RLS
 * applies). The only privileged call is `create_pending_action`, made with
 * the admin client after the user's identity has been verified; Postgres
 * re-validates the payload there and again at commit time.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { startOfMonth } from "@/lib/domain/dates";
import { computeDashboard, type DashboardSummary } from "@/lib/domain/summary";
import type { ActionInput, EntryView, Party, PartyBalance } from "@/lib/domain/types";
import { ACTION_SOURCES } from "@/lib/domain/types";
import {
  LedgerError,
  validateAction,
  validatePartyInput,
  type PartyInput,
} from "@/lib/domain/validation";
import type { DescribeContext } from "@/lib/i18n/describe";
import type { CancelResult, PartyDetail, ProposedAction } from "@/lib/ledger/contracts";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { ApiError, codeFromDbError } from "./http";
import {
  balanceRow,
  commitResultSchema,
  entryHistoryRow,
  parseRows,
  partyRow,
  pendingActionRow,
  reminderRow,
} from "./rows";
import type { SessionUser } from "./session";

const ENTRY_LIMIT = 500;

function check<T>(res: {
  data: T;
  error: { code?: string; message?: string; hint?: string | null } | null;
}): T {
  if (res.error) throw new ApiError(codeFromDbError(res.error), res.error.message);
  return res.data;
}

export async function listBalances(
  sb: SupabaseClient,
  options: { includeArchived?: boolean } = {},
): Promise<PartyBalance[]> {
  let q = sb.from("party_balances").select("*").order("name", { ascending: true });
  if (!options.includeArchived) q = q.is("archived_at", null);
  return parseRows(balanceRow, check(await q));
}

export async function listEntries(
  sb: SupabaseClient,
  options: { partyId?: string; since?: string; limit?: number } = {},
): Promise<EntryView[]> {
  let q = sb
    .from("entry_history")
    .select("*")
    .order("entry_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(options.limit ?? ENTRY_LIMIT);
  if (options.partyId) q = q.eq("party_id", options.partyId);
  if (options.since) q = q.gte("entry_date", options.since);
  return parseRows(entryHistoryRow, check(await q));
}

export async function listReminders(sb: SupabaseClient, partyId?: string) {
  let q = sb.from("reminder_overview").select("*").eq("status", "active").order("due_date");
  if (partyId) q = q.eq("party_id", partyId);
  return parseRows(reminderRow, check(await q));
}

export async function getDashboard(sb: SupabaseClient, today: string): Promise<DashboardSummary> {
  const [balances, monthEntries, recent, reminders] = await Promise.all([
    listBalances(sb),
    listEntries(sb, { since: startOfMonth(today), limit: 2000 }),
    listEntries(sb, { limit: 5 }),
    listReminders(sb),
  ]);
  return { ...computeDashboard(balances, monthEntries, reminders, today), recent };
}

export async function getPartyDetail(sb: SupabaseClient, id: string): Promise<PartyDetail> {
  const partyRes = check(await sb.from("parties").select("*").eq("id", id).maybeSingle());
  if (!partyRes) throw new ApiError("party_not_found");
  const party = partyRow.parse(partyRes);
  const [balances, entries, reminders] = await Promise.all([
    sb.from("party_balances").select("*").eq("party_id", id),
    listEntries(sb, { partyId: id }),
    listReminders(sb, id),
  ]);
  const balance = parseRows(balanceRow, check(balances))[0];
  if (!balance) throw new ApiError("party_not_found");
  return {
    party,
    balance: { ...balance, notes: party.notes },
    entries,
    reminder: reminders[0] ?? null,
  };
}

export async function createParty(sb: SupabaseClient, input: PartyInput): Promise<Party> {
  const v = validatePartyInput(input);
  const row = check(
    await sb
      .from("parties")
      .insert({ name: v.name, name_normalized: v.nameNormalized, phone: v.phone, notes: v.notes })
      .select("*")
      .single(),
  );
  return partyRow.parse(row);
}

export async function updateParty(
  sb: SupabaseClient,
  id: string,
  input: PartyInput & { archived?: boolean },
): Promise<Party> {
  const v = validatePartyInput(input);
  const patch: Record<string, unknown> = {
    name: v.name,
    name_normalized: v.nameNormalized,
    phone: v.phone,
    notes: v.notes,
  };
  if (input.archived !== undefined)
    patch.archived_at = input.archived ? new Date().toISOString() : null;
  const row = check(await sb.from("parties").update(patch).eq("id", id).select("*").maybeSingle());
  if (!row) throw new ApiError("party_not_found");
  return partyRow.parse(row);
}

async function partyName(sb: SupabaseClient, id: unknown): Promise<string | null> {
  if (typeof id !== "string") return null;
  const row = check(await sb.from("parties").select("name").eq("id", id).maybeSingle()) as {
    name: string;
  } | null;
  return row?.name ?? null;
}

async function entryById(sb: SupabaseClient, id: unknown): Promise<EntryView | null> {
  if (typeof id !== "string") return null;
  const row = check(await sb.from("entry_history").select("*").eq("id", id).maybeSingle());
  return row ? entryHistoryRow.parse(row) : null;
}

export async function describeContextFor(
  sb: SupabaseClient,
  payload: Record<string, unknown>,
): Promise<DescribeContext> {
  const replacement = payload.replacement as Record<string, unknown> | undefined;
  const [name, entry, replName] = await Promise.all([
    partyName(sb, payload.party_id),
    entryById(sb, payload.entry_id),
    partyName(sb, replacement?.party_id),
  ]);
  return { partyName: name, entry, replacementPartyName: replName };
}

/**
 * Validate (shape) and create a pending action for the verified user.
 * The user id comes from `user`, which was built from verified JWT claims.
 */
export async function proposeAction(
  user: SessionUser,
  input: ActionInput,
  today: string,
): Promise<ProposedAction> {
  if (!(ACTION_SOURCES as readonly string[]).includes(input.source)) {
    throw new LedgerError("invalid_payload", "unknown source");
  }
  validateAction(input.intent, input.payload, today);
  const admin = getSupabaseAdminClient();
  if (!admin) throw new ApiError("not_configured", "SUPABASE_SECRET_KEY is not set");
  const row = check(
    await admin.rpc("create_pending_action", {
      p_user_id: user.userId,
      p_intent: input.intent,
      p_payload: input.payload,
      p_source: input.source,
    }),
  );
  const action = pendingActionRow.parse(row);
  // Context is read as the user (RLS), from the STORED payload.
  const context = await describeContextFor(user.supabase, action.payload);
  return { action, context, today };
}

export async function confirmAction(sb: SupabaseClient, id: string) {
  const data = check(await sb.rpc("commit_pending_action", { p_action_id: id }));
  return commitResultSchema.parse(data);
}

export async function cancelAction(sb: SupabaseClient, id: string): Promise<CancelResult> {
  const data = check(await sb.rpc("cancel_pending_action", { p_action_id: id })) as CancelResult;
  return { status: "cancelled", action_id: data.action_id };
}
