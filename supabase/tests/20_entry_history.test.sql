-- entry_history view (runs after 10_ledger_integrity, reusing its data).
\set A '''aaaaaaaa-0000-4000-8000-000000000001'''

set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';

select test.ok((select count(*) from public.entry_history) = (select count(*) from public.ledger_entries),
  'entry_history has one row per entry');
select test.ok(not exists (
    select 1 from public.entry_history h
    where h.kind = 'reversal' and (h.reverses_kind is null)),
  'every reversal row names what it reversed');
select test.ok(exists (
    select 1 from public.entry_history h
    where h.reversed_by_entry_id is not null and h.kind <> 'reversal'),
  'reversed entries point at their reversal');
select test.ok(not exists (
    select 1 from public.entry_history h where h.kind in ('gave','got') and h.party_name is null),
  'customer entries carry the customer name');
reset role;

set role authenticated;
set request.jwt.claim.sub = 'bbbbbbbb-0000-4000-8000-000000000002';
select test.ok((select count(*) from public.entry_history) = 0, 'user B sees none of user A''s history');
reset role;

set role anon;
select test.throws($$select count(*) from public.entry_history$$, 'permission denied', 'anonymous users cannot read history');
reset role;

select test.ok(true, 'ENTRY HISTORY TESTS PASSED');
