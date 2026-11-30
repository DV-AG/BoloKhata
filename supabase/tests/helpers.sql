-- Test helpers (test-only). Loaded after the migrations.
create schema if not exists test;

create or replace function test.ok(cond boolean, description text)
returns void language plpgsql as $$
begin
  if cond is distinct from true then
    raise exception 'FAILED: %', description;
  end if;
  raise notice 'ok - %', description;
end;
$$;

-- Run SQL and assert it fails with a message matching pattern (case-insensitive).
create or replace function test.throws(sql text, pattern text, description text)
returns void language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    if sqlerrm ~* pattern then
      raise notice 'ok - % (got: %)', description, sqlerrm;
      return;
    end if;
    raise exception 'FAILED: % - wrong error: %', description, sqlerrm;
  end;
  raise exception 'FAILED: % - expected an error matching "%"', description, pattern;
end;
$$;

grant usage on schema test to anon, authenticated, service_role;
grant execute on all functions in schema test to anon, authenticated, service_role;
