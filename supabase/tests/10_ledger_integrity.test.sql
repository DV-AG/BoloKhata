-- =============================================================================
-- Ledger integrity, RLS and pending-action tests.
-- Run by scripts/db-test.sh (psql, ON_ERROR_STOP). Any failure aborts the run.
-- =============================================================================
\set A '''aaaaaaaa-0000-4000-8000-000000000001'''
\set B '''bbbbbbbb-0000-4000-8000-000000000002'''

insert into auth.users (id, email, raw_user_meta_data) values
  (:A, 'a@example.test', '{"full_name":"Asha Stores"}'),
  (:B, 'b@example.test', '{}');

select test.ok((select count(*) from public.profiles) = 2, 'profiles are created on sign-up');
select test.ok((select display_name from public.profiles where id = :A) = 'Asha Stores', 'profile takes full_name');

-- ---------------------------------------------------------------- user A setup
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';

insert into public.parties (name) values ('  Ramesh Kumar ') returning id as ramesh \gset
insert into public.parties (name, phone) values ('Sita', '+919876543210') returning id as sita \gset
select test.ok((select name from public.parties where id = :'ramesh') = 'Ramesh Kumar', 'party name is trimmed');
select test.ok((select name_normalized from public.parties where id = :'ramesh') = 'ramesh kumar', 'party name is normalized');

-- Direct writes to protected tables are refused.
select test.throws($$insert into public.ledger_entries (user_id, party_id, kind, amount_paise, entry_date, source)
  values (auth.uid(), (select id from public.parties limit 1), 'gave', 100, current_date, 'manual')$$,
  'permission denied', 'client cannot insert ledger entries directly');
select test.throws($$insert into public.pending_actions (user_id, intent, payload, source)
  values (auth.uid(), 'record_gave', '{}', 'voice')$$,
  'permission denied', 'client cannot insert pending actions directly');
select test.throws($$select public.create_pending_action(auth.uid(), 'record_got', '{}', 'voice')$$,
  'permission denied', 'client cannot call create_pending_action');
select test.throws($$insert into public.parties (user_id, name) values ('bbbbbbbb-0000-4000-8000-000000000002', 'Evil')$$,
  'permission denied', 'client cannot choose user_id for a party');
select test.throws($$delete from public.parties$$, 'permission denied', 'client cannot delete parties');
select test.throws($$insert into public.reminders (user_id, party_id, due_date) values (auth.uid(), (select id from public.parties limit 1), current_date)$$,
  'permission denied', 'client cannot create reminders directly');

reset role;

-- ------------------------------------------------- server creates pending action
set role service_role;

select (public.create_pending_action(:A, 'record_gave', jsonb_build_object(
  'party_id', :'ramesh', 'amount_paise', 100000, 'entry_date', public.today_ist()::text,
  'due_date', (public.today_ist() + 7)::text, 'note', 'cement'), 'voice')).id as gave1 \gset

-- Validation inside create_pending_action.
select test.throws(format($$select public.create_pending_action(%L, 'record_gave', '{"party_id":"%s","amount_paise":0,"entry_date":"%s"}', 'voice')$$, :A, :'ramesh', public.today_ist()), 'invalid_amount', 'zero amount rejected');
select test.throws(format($$select public.create_pending_action(%L, 'record_gave', '{"party_id":"%s","amount_paise":-5,"entry_date":"%s"}', 'voice')$$, :A, :'ramesh', public.today_ist()), 'invalid_amount', 'negative amount rejected');
select test.throws(format($$select public.create_pending_action(%L, 'record_gave', '{"party_id":"%s","amount_paise":10.5,"entry_date":"%s"}', 'voice')$$, :A, :'ramesh', public.today_ist()), 'invalid_amount', 'fractional paise rejected');
select test.throws(format($$select public.create_pending_action(%L, 'record_gave', '{"party_id":"%s","amount_paise":1000000001,"entry_date":"%s"}', 'voice')$$, :A, :'ramesh', public.today_ist()), 'invalid_amount', 'amount above one crore rejected');
select test.throws(format($$select public.create_pending_action(%L, 'record_gave', '{"party_id":"%s","amount_paise":"100","entry_date":"%s"}', 'voice')$$, :A, :'ramesh', public.today_ist()), 'invalid_amount', 'string amount rejected');
select test.throws(format($$select public.create_pending_action(%L, 'record_got', '{"party_id":"%s","amount_paise":100,"entry_date":"%s"}', 'voice')$$, :A, :'ramesh', public.today_ist() + 1), 'invalid_date', 'future entry date rejected');
select test.throws(format($$select public.create_pending_action(%L, 'record_got', '{"party_id":"%s","amount_paise":100,"entry_date":"2026-02-30"}', 'voice')$$, :A, :'ramesh'), 'invalid_date', 'impossible date rejected');
select test.throws(format($$select public.create_pending_action(%L, 'record_got', '{"party_id":"%s","amount_paise":100,"entry_date":"%s","due_date":"%s"}', 'voice')$$, :A, :'ramesh', public.today_ist(), public.today_ist() + 3), 'unexpected field', 'due date not allowed on a payment');
select test.throws(format($$select public.create_pending_action(%L, 'record_got', '{"party_id":"%s","amount_paise":100,"entry_date":"%s"}', 'voice')$$, :B, :'ramesh', public.today_ist()), 'party_not_found', 'cannot use another user''s customer');
select test.throws(format($$select public.create_pending_action(%L, 'record_got', '{"party_id":"%s","new_party_name":"X","amount_paise":100,"entry_date":"%s"}', 'voice')$$, :A, :'ramesh', public.today_ist()), 'exactly one', 'party_id and new_party_name are exclusive');
select test.throws(format($$select public.create_pending_action(%L, 'record_expense', '{"amount_paise":100,"entry_date":"%s","category":"gold"}', 'voice')$$, :A, public.today_ist()), 'category', 'unknown expense category rejected');
select test.throws(format($$select public.create_pending_action(%L, 'record_gave', '{"party_id":"%s","amount_paise":100,"entry_date":"%s","user_id":"x"}', 'voice')$$, :A, :'ramesh', public.today_ist()), 'unexpected field', 'unknown payload fields rejected');
select test.throws(format($$select public.create_pending_action(%L, 'delete_everything', '{}', 'voice')$$, :A), 'invalid_intent', 'unknown intent rejected');
select test.throws($$select public.create_pending_action('cccccccc-0000-4000-8000-000000000003', 'record_expense', '{}', 'voice')$$, 'invalid_user', 'unknown user rejected');

reset role;

-- -------------------------------------------------------------- commit as user A
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';

select test.ok((select count(*) from public.ledger_entries) = 0, 'nothing is written before confirmation');
select test.ok((public.commit_pending_action(:'gave1') ->> 'status') = 'committed', 'confirmed action commits');
select test.ok((public.commit_pending_action(:'gave1') ->> 'idempotent_replay') = 'true', 'second commit is an idempotent replay');
select test.ok((select count(*) from public.ledger_entries) = 1, 'double commit creates exactly one entry');
select test.ok((select balance_paise from public.party_balances where party_id = :'ramesh') = 100000, 'balance after credit is ₹1,000');
select test.ok((select state from public.reminder_overview where party_id = :'ramesh') = 'upcoming', 'due date created an upcoming reminder');
select test.ok((select count(*) from public.audit_log) = 1, 'commit is audited');

-- Append-only: no updates or deletes from the client.
select test.throws($$update public.ledger_entries set amount_paise = 1$$, 'permission denied', 'client cannot update entries');
select test.throws($$delete from public.ledger_entries$$, 'permission denied', 'client cannot delete entries');
-- Reminders: may dismiss, may not re-date or re-activate.
select test.throws($$update public.reminders set due_date = current_date + 100$$, 'permission denied', 'client cannot change due dates directly');

reset role;

-- ------------------------------------------------------------ user B isolation
set role authenticated;
set request.jwt.claim.sub = 'bbbbbbbb-0000-4000-8000-000000000002';
select test.ok((select count(*) from public.parties) = 0, 'user B cannot see user A''s customers');
select test.ok((select count(*) from public.ledger_entries) = 0, 'user B cannot see user A''s entries');
select test.ok((select count(*) from public.party_balances) = 0, 'user B cannot see user A''s balances');
select test.ok((select count(*) from public.pending_actions) = 0, 'user B cannot see user A''s pending actions');
select test.throws(format($$select public.commit_pending_action(%L)$$, :'gave1'), 'action_not_found', 'user B cannot commit user A''s action');
reset role;

-- -------------------------------------------- partial payment, full payment
set role service_role;
select (public.create_pending_action(:A, 'record_got', jsonb_build_object(
  'party_id', :'ramesh', 'amount_paise', 40000, 'entry_date', public.today_ist()::text, 'payment_mode', 'upi'), 'voice')).id as got1 \gset
select (public.create_pending_action(:A, 'record_got', jsonb_build_object(
  'party_id', :'ramesh', 'amount_paise', 60000, 'entry_date', public.today_ist()::text), 'text')).id as got2 \gset
reset role;

set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
select public.commit_pending_action(:'got1');
select test.ok((select balance_paise from public.party_balances where party_id = :'ramesh') = 60000, 'partial payment leaves ₹600 outstanding');
select test.ok((select outstanding_paise from public.reminder_overview where party_id = :'ramesh') = 60000, 'reminder shows the reduced outstanding amount');
select test.ok((select state from public.reminder_overview where party_id = :'ramesh') = 'upcoming', 'reminder still active after partial payment');
select public.commit_pending_action(:'got2');
select test.ok((select balance_paise from public.party_balances where party_id = :'ramesh') = 0, 'full payment clears the balance');
select test.ok((select state from public.reminder_overview where party_id = :'ramesh') = 'settled', 'reminder is settled when fully paid');
reset role;

-- --------------------------------------------------------------- reversals
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
select id as got2_entry from public.ledger_entries where pending_action_id = :'got2' \gset
reset role;

set role service_role;
select test.throws(format($$select public.create_pending_action(%L, 'reverse_entry', '{"entry_id":"%s"}', 'voice')$$, :A, :'got2'), 'entry_not_found', 'reversal must reference a real entry');
select (public.create_pending_action(:A, 'reverse_entry', jsonb_build_object('entry_id', :'got2_entry', 'reason', 'galat entry'), 'voice')).id as rev1 \gset
select (public.create_pending_action(:A, 'reverse_entry', jsonb_build_object('entry_id', :'got2_entry'), 'voice')).id as rev_dup \gset
reset role;

set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
select public.commit_pending_action(:'rev1');
select test.ok((select balance_paise from public.party_balances where party_id = :'ramesh') = 60000, 'reversing a payment restores the balance');
select test.ok((select state from public.reminder_overview where party_id = :'ramesh') = 'upcoming', 'reminder re-opens when a payment is reversed');
select test.ok((select count(*) from public.ledger_entries where id = :'got2_entry') = 1, 'reversed entry is kept for history');
select test.throws(format($$select public.commit_pending_action(%L)$$, :'rev_dup'), 'already_reversed', 'an entry cannot be reversed twice');
select id as rev1_entry from public.ledger_entries where reverses_entry_id = :'got2_entry' \gset
reset role;

set role service_role;
select test.throws(format($$select public.create_pending_action(%L, 'reverse_entry', '{"entry_id":"%s"}', 'voice')$$, :A, :'rev1_entry'), 'not_reversible', 'a reversal cannot be reversed');
select test.throws(format($$select public.create_pending_action(%L, 'reverse_entry', '{"entry_id":"%s"}', 'voice')$$, :B, :'got2_entry'), 'entry_not_found', 'user B cannot reverse user A''s entry');

-- --------------------------------------------------------------- corrections
-- Correct the ₹400 payment: it was actually ₹450, received from Sita.
select id as got1_entry from public.ledger_entries where pending_action_id = :'got1' \gset
select (public.create_pending_action(:A, 'correct_entry', jsonb_build_object(
  'entry_id', :'got1_entry', 'reason', 'amount galat tha',
  'replacement', jsonb_build_object('kind', 'got', 'party_id', :'sita', 'amount_paise', 45000,
                                    'entry_date', public.today_ist()::text)), 'voice')).id as corr1 \gset
reset role;

set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
select test.ok((public.commit_pending_action(:'corr1') ->> 'reversal_id') is not null, 'correction returns reversal id');
select test.ok((select balance_paise from public.party_balances where party_id = :'ramesh') = 100000, 'correction removed the payment from Ramesh');
select test.ok((select balance_paise from public.party_balances where party_id = :'sita') = -45000, 'correction moved ₹450 to Sita (advance)');
select test.ok((select count(*) from public.ledger_entries where pending_action_id = :'corr1') = 2, 'correction wrote reversal + replacement together');
reset role;

-- A correction whose target gets reversed before commit must fail with no partial writes.
set role service_role;
select id as gave1_entry from public.ledger_entries where pending_action_id = :'gave1' \gset
select (public.create_pending_action(:A, 'correct_entry', jsonb_build_object(
  'entry_id', :'gave1_entry',
  'replacement', jsonb_build_object('kind', 'gave', 'party_id', :'ramesh', 'amount_paise', 120000,
                                    'entry_date', public.today_ist()::text)), 'voice')).id as corr2 \gset
select (public.create_pending_action(:A, 'reverse_entry', jsonb_build_object('entry_id', :'gave1_entry'), 'voice')).id as rev2 \gset
reset role;

set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
select count(*) as entries_before from public.ledger_entries \gset
select public.commit_pending_action(:'rev2');
select test.throws(format($$select public.commit_pending_action(%L)$$, :'corr2'), 'already_reversed', 'stale correction is rejected at commit time');
select test.ok((select count(*) from public.ledger_entries) = :entries_before + 1, 'rejected correction left no partial rows');
select test.ok((select status from public.pending_actions where id = :'corr2') = 'pending', 'rejected correction stays uncommitted');

-- Cancel.
select test.ok((public.cancel_pending_action(:'corr2') ->> 'status') = 'cancelled', 'pending action can be cancelled');
select test.throws(format($$select public.commit_pending_action(%L)$$, :'corr2'), 'action_not_pending', 'cancelled action cannot be committed');
reset role;

-- ------------------------------------------------- expenses + new customers
set role service_role;
select (public.create_pending_action(:A, 'record_expense', jsonb_build_object(
  'amount_paise', 25000, 'entry_date', public.today_ist()::text, 'category', 'transport', 'note', 'auto'), 'voice')).id as exp1 \gset
select (public.create_pending_action(:A, 'record_gave', jsonb_build_object(
  'new_party_name', ' Gupta ji ', 'amount_paise', 5000, 'entry_date', public.today_ist()::text), 'voice')).id as newp \gset
reset role;

set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
select public.commit_pending_action(:'exp1');
select test.ok((select sum(amount_paise) from public.active_entries where kind = 'expense') = 25000, 'expense recorded');
select test.ok((select party_id from public.ledger_entries where pending_action_id = :'exp1') is null, 'expense has no customer');
select test.ok((select count(*) from public.parties where name = 'Gupta ji') = 0, 'new customer not created before confirmation');
select public.commit_pending_action(:'newp');
select test.ok((select balance_paise from public.party_balances where name = 'Gupta ji') = 5000, 'new customer created atomically with entry');
reset role;

-- --------------------------------------------------------------- expiry
set role service_role;
select (public.create_pending_action(:A, 'record_got', jsonb_build_object(
  'party_id', :'sita', 'amount_paise', 100, 'entry_date', public.today_ist()::text), 'voice')).id as old \gset
reset role;
update public.pending_actions set expires_at = now() - interval '1 minute' where id = :'old';

set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
select test.ok((public.commit_pending_action(:'old') ->> 'status') = 'expired', 'expired action is not committed');
select test.ok((select status from public.pending_actions where id = :'old') = 'expired', 'expired status is persisted');
select test.ok((select count(*) from public.ledger_entries where pending_action_id = :'old') = 0, 'expired action wrote nothing');

-- --------------------------------------------------------- reminders & WhatsApp
select reminder_id from public.reminder_overview where party_id = :'ramesh' and status = 'active' \gset
select test.ok((select whatsapp_link_opened_at from public.reminders where id = :'reminder_id') is null, 'no WhatsApp link opened yet');
select public.mark_whatsapp_link_opened(:'reminder_id');
select test.ok((select whatsapp_link_opened_at from public.reminders where id = :'reminder_id') is not null, 'link-opened time is recorded (not "sent")');
update public.reminders set status = 'dismissed' where id = :'reminder_id';
select test.ok((select state from public.reminder_overview where reminder_id = :'reminder_id') = 'dismissed', 'user can dismiss a reminder');
select test.throws(format($$update public.reminders set status = 'active' where id = %L$$, :'reminder_id'), 'row-level security', 'user cannot re-activate a reminder directly');
reset role;

-- -------------------------------------------- append-only even for service role
set role service_role;
select test.throws($$update public.ledger_entries set amount_paise = 1$$, 'append-only', 'service role cannot update entries either');
reset role;

-- ---------------------------------------------------------------- anon
set role anon;
select test.throws($$select count(*) from public.ledger_entries$$, 'permission denied', 'anonymous users cannot read entries');
select test.throws($$select count(*) from public.party_balances$$, 'permission denied', 'anonymous users cannot read balances');
select test.throws(format($$select public.commit_pending_action(%L)$$, :'gave1'), 'permission denied', 'anonymous users cannot commit');
reset role;

select test.ok(true, 'LEDGER INTEGRITY TESTS PASSED');
