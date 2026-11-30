-- =============================================================================
-- BoloKhata initial schema
--
-- Financial integrity rules enforced HERE (not only in application code):
--   * Money is bigint paise; every entry amount is 1 ..= 1,000,000,000 (₹1 crore).
--   * ledger_entries is append-only: no UPDATE ever, no DELETE for app roles.
--   * Clients cannot write ledger_entries or pending_actions directly.
--   * Pending actions are created only by the server (service role) through
--     create_pending_action(), which validates the payload.
--   * Committing (after user confirmation) happens through
--     commit_pending_action(): one transaction, row-locked, idempotent,
--     re-validated at commit time.
--   * Corrections = reversal + replacement entry, in the same transaction.
--   * Balances and reminder states are DERIVED from the ledger, never stored.
--
-- Keep limits in sync with src/lib/domain/money.ts.
-- =============================================================================

create extension if not exists pg_trgm with schema extensions;

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------

-- Business "today" is Indian Standard Time, regardless of server time zone.
create or replace function public.today_ist()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Asia/Kolkata')::date;
$$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Profiles
-- -----------------------------------------------------------------------------

create table public.profiles (
  id             uuid primary key references auth.users (id) on delete cascade,
  display_name   text check (char_length(display_name) <= 80),
  business_name  text check (char_length(business_name) <= 120),
  preferred_lang text not null default 'hinglish' check (preferred_lang in ('hi', 'en', 'hinglish')),
  upi_vpa        text check (upi_vpa ~ '^[A-Za-z0-9._-]{2,256}@[A-Za-z][A-Za-z0-9.-]{1,63}$'),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- Create a profile row automatically when a user signs up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'), 80))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- -----------------------------------------------------------------------------
-- Parties (customers). Supplier payables are out of MVP scope.
-- -----------------------------------------------------------------------------

create table public.parties (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name            text not null check (char_length(btrim(name)) between 1 and 80),
  -- Lower-case, Latin-script form used for fuzzy matching (set by the app;
  -- defaults to lower(name)).
  name_normalized text not null check (char_length(name_normalized) between 1 and 80),
  aliases         text[] not null default '{}' check (cardinality(aliases) <= 10),
  phone           text check (phone ~ '^\+?[0-9]{10,15}$'),
  notes           text check (char_length(notes) <= 280),
  archived_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (id, user_id)
);

create index parties_user_idx on public.parties (user_id) where archived_at is null;
create index parties_name_trgm_idx on public.parties using gin (name_normalized extensions.gin_trgm_ops);

create or replace function public.parties_normalize()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.name := btrim(new.name);
  if new.name_normalized is null or btrim(new.name_normalized) = '' then
    new.name_normalized := lower(new.name);
  end if;
  return new;
end;
$$;

create trigger parties_normalize before insert or update on public.parties
  for each row execute function public.parties_normalize();
create trigger parties_updated_at before update on public.parties
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Pending actions: server-created drafts awaiting user confirmation
-- -----------------------------------------------------------------------------

create table public.pending_actions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  intent       text not null check (intent in (
                 'record_gave', 'record_got', 'record_expense',
                 'reverse_entry', 'correct_entry', 'set_due_date')),
  payload      jsonb not null,
  source       text not null check (source in ('voice', 'text', 'manual')),
  status       text not null default 'pending'
               check (status in ('pending', 'committed', 'cancelled', 'expired')),
  result       jsonb,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null default now() + interval '10 minutes',
  resolved_at  timestamptz
);

create index pending_actions_user_idx on public.pending_actions (user_id, created_at desc);

-- -----------------------------------------------------------------------------
-- Ledger entries: APPEND-ONLY
-- -----------------------------------------------------------------------------

create table public.ledger_entries (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users (id) on delete cascade,
  party_id          uuid,
  kind              text not null check (kind in ('gave', 'got', 'expense', 'reversal')),
  amount_paise      bigint not null check (amount_paise between 1 and 1000000000),
  entry_date        date not null,
  category          text check (category in (
                      'stock', 'rent', 'salary', 'transport', 'electricity',
                      'food', 'repairs', 'other')),
  note              text check (char_length(note) <= 280),
  payment_mode      text check (payment_mode in ('cash', 'upi', 'bank', 'other')),
  source            text not null check (source in ('voice', 'text', 'manual')),
  pending_action_id uuid references public.pending_actions (id),
  reverses_entry_id uuid unique references public.ledger_entries (id),
  created_at        timestamptz not null default now(),

  -- A party must belong to the same user.
  foreign key (party_id, user_id) references public.parties (id, user_id),

  constraint ledger_kind_shape check (
    case kind
      when 'gave'     then party_id is not null and category is null and reverses_entry_id is null
      when 'got'      then party_id is not null and category is null and reverses_entry_id is null
      when 'expense'  then party_id is null and category is not null and reverses_entry_id is null
      when 'reversal' then reverses_entry_id is not null
    end
  )
);

create index ledger_user_date_idx on public.ledger_entries (user_id, entry_date desc, created_at desc);
create index ledger_party_idx on public.ledger_entries (party_id) where party_id is not null;
create index ledger_pending_idx on public.ledger_entries (pending_action_id);

create or replace function public.ledger_block_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'ledger_entries is append-only: create a reversal instead'
    using errcode = 'P0001';
end;
$$;

-- Applies to EVERY role, including the service role.
create trigger ledger_no_update before update on public.ledger_entries
  for each row execute function public.ledger_block_mutation();

-- -----------------------------------------------------------------------------
-- Reminders: one active payment deadline per party
-- -----------------------------------------------------------------------------

create table public.reminders (
  id                       uuid primary key default gen_random_uuid(),
  user_id                  uuid not null references auth.users (id) on delete cascade,
  party_id                 uuid not null,
  due_date                 date not null,
  note                     text check (char_length(note) <= 280),
  status                   text not null default 'active' check (status in ('active', 'dismissed')),
  -- When the user last OPENED a WhatsApp link. This is not proof that a
  -- message was sent; the app cannot verify that.
  whatsapp_link_opened_at  timestamptz,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  foreign key (party_id, user_id) references public.parties (id, user_id)
);

create unique index reminders_one_active_per_party on public.reminders (party_id) where status = 'active';
create index reminders_user_due_idx on public.reminders (user_id, due_date) where status = 'active';
create trigger reminders_updated_at before update on public.reminders
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Audit log (written only by security-definer functions)
-- -----------------------------------------------------------------------------

create table public.audit_log (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  action     text not null,
  entity     text not null,
  entity_id  uuid,
  details    jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create index audit_log_user_idx on public.audit_log (user_id, created_at desc);

-- -----------------------------------------------------------------------------
-- Derived views (security_invoker: the caller's RLS applies)
-- -----------------------------------------------------------------------------

-- Entries that currently count: not reversals and not reversed.
create view public.active_entries with (security_invoker = true) as
select e.*
from public.ledger_entries e
where e.kind <> 'reversal'
  and not exists (select 1 from public.ledger_entries r where r.reverses_entry_id = e.id);

-- Balance per party. Positive = the customer owes the user ("lena hai").
-- Negative = the customer has paid in advance.
create view public.party_balances with (security_invoker = true) as
select
  p.id                                                     as party_id,
  p.user_id,
  p.name,
  p.phone,
  p.archived_at,
  coalesce(sum(a.amount_paise) filter (where a.kind = 'gave'), 0)::bigint as total_gave_paise,
  coalesce(sum(a.amount_paise) filter (where a.kind = 'got'), 0)::bigint  as total_got_paise,
  (coalesce(sum(a.amount_paise) filter (where a.kind = 'gave'), 0)
   - coalesce(sum(a.amount_paise) filter (where a.kind = 'got'), 0))::bigint as balance_paise,
  max(a.entry_date)                                        as last_entry_date,
  count(a.id)                                              as entry_count
from public.parties p
left join public.active_entries a on a.party_id = p.id
group by p.id;

-- Reminder state is derived from the CURRENT balance, so partial payments,
-- full payments and reversals are reflected automatically.
create view public.reminder_overview with (security_invoker = true) as
select
  r.id          as reminder_id,
  r.user_id,
  r.party_id,
  b.name        as party_name,
  b.phone       as party_phone,
  r.due_date,
  r.note,
  r.status,
  r.whatsapp_link_opened_at,
  greatest(b.balance_paise, 0)::bigint as outstanding_paise,
  case
    when r.status = 'dismissed'           then 'dismissed'
    when b.balance_paise <= 0             then 'settled'
    when r.due_date < public.today_ist()  then 'overdue'
    when r.due_date = public.today_ist()  then 'due_today'
    else 'upcoming'
  end as state
from public.reminders r
join public.party_balances b on b.party_id = r.party_id;

-- -----------------------------------------------------------------------------
-- Validation (shared by create and commit)
-- -----------------------------------------------------------------------------

create or replace function public._fail(code text, message text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  raise exception '%: %', code, message using errcode = 'P0001', hint = code;
end;
$$;

create or replace function public._validate_amount(p jsonb)
returns bigint
language plpgsql
set search_path = ''
as $$
declare
  v numeric;
begin
  if jsonb_typeof(p -> 'amount_paise') is distinct from 'number' then
    perform public._fail('invalid_amount', 'amount_paise must be a number');
  end if;
  v := (p ->> 'amount_paise')::numeric;
  if v <> trunc(v) or v < 1 or v > 1000000000 then
    perform public._fail('invalid_amount', 'amount_paise must be an integer between 1 and 1000000000');
  end if;
  return v::bigint;
end;
$$;

create or replace function public._validate_date(p jsonb, key text, min_d date, max_d date)
returns date
language plpgsql
set search_path = ''
as $$
declare
  d date;
begin
  if jsonb_typeof(p -> key) is distinct from 'string' or (p ->> key) !~ '^\d{4}-\d{2}-\d{2}$' then
    perform public._fail('invalid_date', key || ' must be YYYY-MM-DD');
  end if;
  begin
    d := (p ->> key)::date;
  exception when others then
    perform public._fail('invalid_date', key || ' is not a real date');
  end;
  if d < min_d or d > max_d then
    perform public._fail('invalid_date', key || ' is out of the allowed range');
  end if;
  return d;
end;
$$;

create or replace function public._assert_only_keys(p jsonb, allowed text[])
returns void
language plpgsql
set search_path = ''
as $$
declare
  k text;
begin
  if jsonb_typeof(p) is distinct from 'object' then
    perform public._fail('invalid_payload', 'payload must be a JSON object');
  end if;
  for k in select jsonb_object_keys(p) loop
    if not (k = any (allowed)) then
      perform public._fail('invalid_payload', 'unexpected field: ' || k);
    end if;
  end loop;
end;
$$;

create or replace function public._validate_optional_text(p jsonb, key text, max_len int)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p ? key and jsonb_typeof(p -> key) <> 'null' then
    if jsonb_typeof(p -> key) <> 'string' or char_length(p ->> key) > max_len then
      perform public._fail('invalid_payload', key || ' must be text of at most ' || max_len || ' characters');
    end if;
  end if;
end;
$$;

create or replace function public._assert_party(p_user uuid, p_party uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_party is null or not exists (
    select 1 from public.parties
    where id = p_party and user_id = p_user and archived_at is null
  ) then
    perform public._fail('party_not_found', 'customer not found');
  end if;
end;
$$;

-- Validates one entry body (used by record_* and by correct_entry.replacement).
create or replace function public._validate_entry_body(p_user uuid, p_kind text, p jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  has_party boolean := p ? 'party_id' and jsonb_typeof(p -> 'party_id') = 'string';
  has_new   boolean := p ? 'new_party_name' and jsonb_typeof(p -> 'new_party_name') = 'string';
begin
  perform public._validate_amount(p);
  perform public._validate_date(p, 'entry_date', public.today_ist() - 366, public.today_ist());
  perform public._validate_optional_text(p, 'note', 280);

  if p ? 'payment_mode' and jsonb_typeof(p -> 'payment_mode') <> 'null'
     and not ((p ->> 'payment_mode') = any (array['cash', 'upi', 'bank', 'other'])) then
    perform public._fail('invalid_payload', 'unknown payment_mode');
  end if;

  if p_kind in ('gave', 'got') then
    if has_party = has_new then
      perform public._fail('invalid_payload', 'exactly one of party_id or new_party_name is required');
    end if;
    if has_party then
      begin
        perform public._assert_party(p_user, (p ->> 'party_id')::uuid);
      exception when invalid_text_representation then
        perform public._fail('party_not_found', 'customer not found');
      end;
    else
      if char_length(btrim(p ->> 'new_party_name')) not between 1 and 80 then
        perform public._fail('invalid_payload', 'new_party_name must be 1-80 characters');
      end if;
    end if;
    if p ? 'category' and jsonb_typeof(p -> 'category') <> 'null' then
      perform public._fail('invalid_payload', 'category is only for expenses');
    end if;
    if p ? 'due_date' and jsonb_typeof(p -> 'due_date') <> 'null' then
      if p_kind <> 'gave' then
        perform public._fail('invalid_payload', 'due_date is only allowed when giving credit');
      end if;
      perform public._validate_date(p, 'due_date', public.today_ist(), public.today_ist() + 366);
    end if;
  elsif p_kind = 'expense' then
    if has_party or has_new then
      perform public._fail('invalid_payload', 'expenses are not linked to a customer');
    end if;
    if jsonb_typeof(p -> 'category') is distinct from 'string' or not ((p ->> 'category') = any (array[
         'stock', 'rent', 'salary', 'transport', 'electricity', 'food', 'repairs', 'other'])) then
      perform public._fail('invalid_payload', 'a valid expense category is required');
    end if;
    if p ? 'due_date' and jsonb_typeof(p -> 'due_date') <> 'null' then
      perform public._fail('invalid_payload', 'due_date is only allowed when giving credit');
    end if;
  else
    perform public._fail('invalid_payload', 'unknown entry kind');
  end if;
end;
$$;

create or replace function public._assert_reversible(p_user uuid, p_entry uuid)
returns public.ledger_entries
language plpgsql
set search_path = ''
as $$
declare
  e public.ledger_entries;
begin
  select * into e from public.ledger_entries where id = p_entry and user_id = p_user;
  if not found then
    perform public._fail('entry_not_found', 'entry not found');
  end if;
  if e.kind = 'reversal' then
    perform public._fail('not_reversible', 'a reversal cannot itself be reversed');
  end if;
  if exists (select 1 from public.ledger_entries where reverses_entry_id = e.id) then
    perform public._fail('already_reversed', 'this entry has already been reversed');
  end if;
  return e;
end;
$$;

create or replace function public._uuid_field(p jsonb, key text, err text)
returns uuid
language plpgsql
set search_path = ''
as $$
begin
  if jsonb_typeof(p -> key) is distinct from 'string' then
    perform public._fail(err, key || ' is required');
  end if;
  return (p ->> key)::uuid;
exception when invalid_text_representation then
  perform public._fail(err, key || ' is not a valid id');
  return null;
end;
$$;

-- Full validation of an intent + payload for a user. Raises on any problem.
create or replace function public._validate_action(p_user uuid, p_intent text, p jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  repl jsonb;
begin
  case p_intent
    when 'record_gave' then
      perform public._assert_only_keys(p, array['party_id', 'new_party_name', 'amount_paise', 'entry_date', 'note', 'payment_mode', 'due_date']);
      perform public._validate_entry_body(p_user, 'gave', p);
    when 'record_got' then
      perform public._assert_only_keys(p, array['party_id', 'new_party_name', 'amount_paise', 'entry_date', 'note', 'payment_mode']);
      perform public._validate_entry_body(p_user, 'got', p);
    when 'record_expense' then
      perform public._assert_only_keys(p, array['amount_paise', 'entry_date', 'category', 'note', 'payment_mode']);
      perform public._validate_entry_body(p_user, 'expense', p);
    when 'reverse_entry' then
      perform public._assert_only_keys(p, array['entry_id', 'reason']);
      perform public._validate_optional_text(p, 'reason', 280);
      perform public._assert_reversible(p_user, public._uuid_field(p, 'entry_id', 'entry_not_found'));
    when 'correct_entry' then
      perform public._assert_only_keys(p, array['entry_id', 'reason', 'replacement']);
      perform public._validate_optional_text(p, 'reason', 280);
      perform public._assert_reversible(p_user, public._uuid_field(p, 'entry_id', 'entry_not_found'));
      repl := p -> 'replacement';
      if jsonb_typeof(repl) is distinct from 'object'
         or jsonb_typeof(repl -> 'kind') is distinct from 'string'
         or not ((repl ->> 'kind') = any (array['gave', 'got', 'expense'])) then
        perform public._fail('invalid_payload', 'replacement.kind must be gave, got or expense');
      end if;
      perform public._assert_only_keys(repl, array['kind', 'party_id', 'amount_paise', 'entry_date', 'category', 'note', 'payment_mode']);
      perform public._validate_entry_body(p_user, repl ->> 'kind', repl);
    when 'set_due_date' then
      perform public._assert_only_keys(p, array['party_id', 'due_date', 'note']);
      perform public._assert_party(p_user, public._uuid_field(p, 'party_id', 'party_not_found'));
      perform public._validate_date(p, 'due_date', public.today_ist(), public.today_ist() + 366);
      perform public._validate_optional_text(p, 'note', 280);
    else
      perform public._fail('invalid_intent', 'unknown intent');
  end case;
end;
$$;

-- -----------------------------------------------------------------------------
-- Public API functions
-- -----------------------------------------------------------------------------

-- Called ONLY by the server with the secret/service-role key, after it has
-- verified the user's session. p_user_id must come from the verified session.
create or replace function public.create_pending_action(
  p_user_id uuid,
  p_intent  text,
  p_payload jsonb,
  p_source  text
)
returns public.pending_actions
language plpgsql
security definer
set search_path = ''
as $$
declare
  row public.pending_actions;
begin
  if p_user_id is null or not exists (select 1 from auth.users where id = p_user_id) then
    perform public._fail('invalid_user', 'unknown user');
  end if;
  if p_source is null or not (p_source = any (array['voice', 'text', 'manual'])) then
    perform public._fail('invalid_payload', 'unknown source');
  end if;
  perform public._validate_action(p_user_id, p_intent, p_payload);

  insert into public.pending_actions (user_id, intent, payload, source)
  values (p_user_id, p_intent, p_payload, p_source)
  returning * into row;
  return row;
end;
$$;

-- Insert one entry from a validated body. Returns the new entry id.
create or replace function public._insert_entry(
  p_user uuid, p_kind text, p jsonb, p_source text, p_action uuid
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_party uuid;
  v_id uuid;
begin
  if p_kind in ('gave', 'got') then
    if p ? 'new_party_name' and jsonb_typeof(p -> 'new_party_name') = 'string' then
      insert into public.parties (user_id, name, name_normalized)
      values (p_user, btrim(p ->> 'new_party_name'), lower(btrim(p ->> 'new_party_name')))
      returning id into v_party;
    else
      v_party := (p ->> 'party_id')::uuid;
    end if;
  end if;

  insert into public.ledger_entries (
    user_id, party_id, kind, amount_paise, entry_date, category, note, payment_mode,
    source, pending_action_id
  ) values (
    p_user, v_party, p_kind, (p ->> 'amount_paise')::bigint, (p ->> 'entry_date')::date,
    case when p_kind = 'expense' then p ->> 'category' end,
    nullif(btrim(p ->> 'note'), ''), p ->> 'payment_mode', p_source, p_action
  ) returning id into v_id;

  if p_kind = 'gave' and p ? 'due_date' and jsonb_typeof(p -> 'due_date') = 'string' then
    perform public._set_due_date(p_user, v_party, (p ->> 'due_date')::date, null);
  end if;
  return v_id;
end;
$$;

create or replace function public._set_due_date(p_user uuid, p_party uuid, p_due date, p_note text)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
begin
  update public.reminders set status = 'dismissed'
  where party_id = p_party and user_id = p_user and status = 'active';
  insert into public.reminders (user_id, party_id, due_date, note)
  values (p_user, p_party, p_due, nullif(btrim(p_note), ''))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public._insert_reversal(
  p_user uuid, p_entry uuid, p_reason text, p_source text, p_action uuid
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  e public.ledger_entries;
  v_id uuid;
begin
  -- Lock the original so two concurrent reversals cannot both pass the check.
  perform 1 from public.ledger_entries where id = p_entry and user_id = p_user for update;
  e := public._assert_reversible(p_user, p_entry);
  insert into public.ledger_entries (
    user_id, party_id, kind, amount_paise, entry_date, note, source,
    pending_action_id, reverses_entry_id
  ) values (
    p_user, e.party_id, 'reversal', e.amount_paise, public.today_ist(),
    nullif(btrim(p_reason), ''), p_source, p_action, e.id
  ) returning id into v_id;
  return v_id;
end;
$$;

-- Commit a confirmed pending action. Called by the signed-in user.
-- Idempotent: committing an already-committed action returns the same result.
create or replace function public.commit_pending_action(p_action_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  a public.pending_actions;
  p jsonb;
  v_result jsonb;
  v_entry uuid;
  v_reversal uuid;
  v_reminder uuid;
begin
  if v_user is null then
    perform public._fail('not_authenticated', 'sign in required');
  end if;

  select * into a from public.pending_actions
  where id = p_action_id and user_id = v_user
  for update;

  if not found then
    perform public._fail('action_not_found', 'pending action not found');
  end if;

  if a.status = 'committed' then
    return a.result || jsonb_build_object('idempotent_replay', true);
  elsif a.status <> 'pending' then
    perform public._fail('action_not_pending', 'this action was ' || a.status);
  end if;

  if a.expires_at < now() then
    -- Not raised, so the status change is kept.
    update public.pending_actions set status = 'expired', resolved_at = now() where id = a.id;
    return jsonb_build_object('status', 'expired', 'action_id', a.id);
  end if;

  -- Re-validate: state may have changed since creation (archived customer,
  -- entry reversed elsewhere, date rolled over, ...). Any failure aborts the
  -- whole transaction, so nothing partial is ever written.
  p := a.payload;
  perform public._validate_action(v_user, a.intent, p);

  case a.intent
    when 'record_gave' then
      v_entry := public._insert_entry(v_user, 'gave', p, a.source, a.id);
    when 'record_got' then
      v_entry := public._insert_entry(v_user, 'got', p, a.source, a.id);
    when 'record_expense' then
      v_entry := public._insert_entry(v_user, 'expense', p, a.source, a.id);
    when 'reverse_entry' then
      v_reversal := public._insert_reversal(v_user, (p ->> 'entry_id')::uuid, p ->> 'reason', a.source, a.id);
    when 'correct_entry' then
      v_reversal := public._insert_reversal(v_user, (p ->> 'entry_id')::uuid, p ->> 'reason', a.source, a.id);
      v_entry := public._insert_entry(v_user, p -> 'replacement' ->> 'kind', p -> 'replacement', a.source, a.id);
    when 'set_due_date' then
      v_reminder := public._set_due_date(v_user, (p ->> 'party_id')::uuid, (p ->> 'due_date')::date, p ->> 'note');
  end case;

  v_result := jsonb_strip_nulls(jsonb_build_object(
    'status', 'committed',
    'action_id', a.id,
    'intent', a.intent,
    'entry_id', v_entry,
    'reversal_id', v_reversal,
    'reminder_id', v_reminder
  ));

  update public.pending_actions
  set status = 'committed', result = v_result, resolved_at = now()
  where id = a.id;

  insert into public.audit_log (user_id, action, entity, entity_id, details)
  values (v_user, a.intent, 'pending_action', a.id,
          jsonb_build_object('payload', p, 'result', v_result, 'source', a.source));

  return v_result;
end;
$$;

create or replace function public.cancel_pending_action(p_action_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  a public.pending_actions;
begin
  if v_user is null then
    perform public._fail('not_authenticated', 'sign in required');
  end if;
  select * into a from public.pending_actions
  where id = p_action_id and user_id = v_user for update;
  if not found then
    perform public._fail('action_not_found', 'pending action not found');
  end if;
  if a.status = 'cancelled' then
    return jsonb_build_object('status', 'cancelled', 'action_id', a.id);
  elsif a.status <> 'pending' then
    perform public._fail('action_not_pending', 'this action was ' || a.status);
  end if;
  update public.pending_actions set status = 'cancelled', resolved_at = now() where id = a.id;
  return jsonb_build_object('status', 'cancelled', 'action_id', a.id);
end;
$$;

-- Records that the user OPENED a WhatsApp reminder link (not that it was sent).
create or replace function public.mark_whatsapp_link_opened(p_reminder_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    perform public._fail('not_authenticated', 'sign in required');
  end if;
  update public.reminders set whatsapp_link_opened_at = now()
  where id = p_reminder_id and user_id = v_user;
  if not found then
    perform public._fail('reminder_not_found', 'reminder not found');
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Row-Level Security
-- -----------------------------------------------------------------------------

alter table public.profiles        enable row level security;
alter table public.parties         enable row level security;
alter table public.pending_actions enable row level security;
alter table public.ledger_entries  enable row level security;
alter table public.reminders       enable row level security;
alter table public.audit_log       enable row level security;

create policy "own profile: read"   on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "own profile: update" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "own parties: read"   on public.parties for select to authenticated using (user_id = (select auth.uid()));
create policy "own parties: insert" on public.parties for insert to authenticated with check (user_id = (select auth.uid()));
create policy "own parties: update" on public.parties for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "own pending actions: read" on public.pending_actions for select to authenticated using (user_id = (select auth.uid()));
create policy "own entries: read"         on public.ledger_entries  for select to authenticated using (user_id = (select auth.uid()));
create policy "own reminders: read"       on public.reminders       for select to authenticated using (user_id = (select auth.uid()));
-- Users may only DISMISS a reminder (never re-activate or re-date it directly).
create policy "own reminders: dismiss"    on public.reminders       for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and status = 'dismissed');
create policy "own audit log: read"       on public.audit_log       for select to authenticated using (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Privileges. Supabase grants broad defaults to anon/authenticated, so revoke
-- explicitly and grant back only what each role needs.
-- -----------------------------------------------------------------------------

revoke all on public.profiles, public.parties, public.pending_actions,
              public.ledger_entries, public.reminders, public.audit_log
  from anon, authenticated;
revoke all on public.active_entries, public.party_balances, public.reminder_overview
  from anon, authenticated;

grant select, update (display_name, business_name, preferred_lang, upi_vpa) on public.profiles to authenticated;
grant select, insert (name, name_normalized, aliases, phone, notes),
      update (name, name_normalized, aliases, phone, notes, archived_at) on public.parties to authenticated;
grant select on public.pending_actions, public.ledger_entries, public.audit_log to authenticated;
-- Users may dismiss a reminder; due dates change only via confirmed actions.
grant select, update (status) on public.reminders to authenticated;
grant select on public.active_entries, public.party_balances, public.reminder_overview to authenticated;

-- Functions: nothing is callable by default.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.today_ist() to authenticated;
grant execute on function public.commit_pending_action(uuid) to authenticated;
grant execute on function public.cancel_pending_action(uuid) to authenticated;
grant execute on function public.mark_whatsapp_link_opened(uuid) to authenticated;
-- create_pending_action: service role only.
revoke execute on function public.create_pending_action(uuid, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.create_pending_action(uuid, text, jsonb, text) to service_role;
