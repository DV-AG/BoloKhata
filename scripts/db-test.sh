#!/usr/bin/env bash
# -----------------------------------------------------------------------------
# Database tests: applies supabase/migrations to a throwaway PostgreSQL
# database (with a Supabase shim) and runs supabase/tests/*.test.sql.
#
# Usage:
#   npm run test:db                      # starts a temporary local cluster
#   TEST_DATABASE_URL=postgres://... npm run test:db
#                                        # uses an EMPTY, DISPOSABLE database
#                                        # (CI). Never point this at Supabase.
# Requires PostgreSQL 15+ binaries (initdb, pg_ctl, psql) for local mode.
# -----------------------------------------------------------------------------
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

FILES=(supabase/tests/00_supabase_shim.sql)
for f in supabase/migrations/*.sql; do FILES+=("$f"); done
FILES+=(supabase/tests/helpers.sql)
for f in supabase/tests/*.test.sql; do FILES+=("$f"); done

cleanup() { :; }
trap 'cleanup' EXIT

if [[ -n "${TEST_DATABASE_URL:-}" ]]; then
  URL="$TEST_DATABASE_URL"
  echo "Using TEST_DATABASE_URL (must be an empty, disposable database)."
else
  BIN="$(pg_config --bindir 2>/dev/null || true)"
  if [[ -z "$BIN" || ! -x "$BIN/initdb" ]]; then
    BIN="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)"
  fi
  if [[ -z "$BIN" || ! -x "$BIN/initdb" ]]; then
    echo "PostgreSQL server binaries not found. Install PostgreSQL 15+ or set TEST_DATABASE_URL." >&2
    exit 1
  fi

  WORK="$(mktemp -d /tmp/bolokhata-dbtest.XXXXXX)"
  PORT="${DB_TEST_PORT:-$((54000 + RANDOM % 1000))}"
  AS=()
  if [[ "$(id -u)" == "0" ]]; then
    # PostgreSQL refuses to run as root.
    id postgres >/dev/null 2>&1 || { echo "Running as root requires a 'postgres' OS user." >&2; exit 1; }
    chown postgres "$WORK"
    AS=(runuser -u postgres --)
  fi

  "${AS[@]}" "$BIN/initdb" -D "$WORK/data" -U postgres --auth=trust -E UTF8 --no-locale >/dev/null
  "${AS[@]}" "$BIN/pg_ctl" -D "$WORK/data" -o "-p $PORT -k $WORK -c listen_addresses=127.0.0.1" \
    -l "$WORK/log" -w start >/dev/null
  cleanup() {
    "${AS[@]}" "$BIN/pg_ctl" -D "$WORK/data" -m immediate stop >/dev/null 2>&1 || true
    rm -rf "$WORK"
  }
  URL="postgresql://postgres@127.0.0.1:$PORT/postgres"
fi

for f in "${FILES[@]}"; do
  echo "==> $f"
  psql "$URL" -X -q -t -v ON_ERROR_STOP=1 -f "$f" 2>&1 \
    | sed -e 's/^psql:[^ ]* NOTICE:  /  /' -e '/^[[:space:]]*$/d'
done

echo "Database tests passed."
