-- =============================================================================
-- entry_history: ledger entries with display context, for history screens.
--   * party_name            customer name (null for expenses)
--   * reversed_by_entry_id  set when this entry has been reversed
--   * reverses_kind / reverses_category  for reversal rows, what was reversed
-- security_invoker = true, so the caller's RLS applies to every joined table.
-- =============================================================================

create view public.entry_history with (security_invoker = true) as
select
  e.id,
  e.user_id,
  e.party_id,
  e.kind,
  e.amount_paise,
  e.entry_date,
  e.category,
  e.note,
  e.payment_mode,
  e.source,
  e.pending_action_id,
  e.reverses_entry_id,
  e.created_at,
  p.name      as party_name,
  r.id        as reversed_by_entry_id,
  o.kind      as reverses_kind,
  o.category  as reverses_category
from public.ledger_entries e
left join public.parties p        on p.id = e.party_id
left join public.ledger_entries r on r.reverses_entry_id = e.id
left join public.ledger_entries o on o.id = e.reverses_entry_id;

revoke all on public.entry_history from anon, authenticated;
grant select on public.entry_history to authenticated;
