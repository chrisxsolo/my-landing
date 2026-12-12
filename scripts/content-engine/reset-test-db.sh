#!/usr/bin/env bash
# Rebuilds the LOCAL test database: production schema baseline + the new
# content-engine migrations (+ their verify scripts). Never touches production.
#
# Usage: ./scripts/content-engine/reset-test-db.sh
#
# Prerequisites:
#   - Docker running (supabase start already executed)
#   - supabase/test/prod-baseline.sql present (run: supabase db dump --linked -f supabase/test/prod-baseline.sql)
#   - psql available (brew install libpq && brew link --force libpq)
set -euo pipefail
cd "$(dirname "$0")/../.."

DB_URL="${SUPABASE_TEST_DB_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"

# Accept only a single loopback authority. libpq URL parameters can override
# the host, so refuse them and never include connection strings in diagnostics.
LOCAL_DB='^postgres(ql)?://[a-zA-Z0-9_]+(:[a-zA-Z0-9._%~-]+)?@(127[.]0[.]0[.]1|localhost):[0-9]{1,5}/[a-zA-Z0-9_]+$'
if [[ ! "$DB_URL" =~ $LOCAL_DB ]]; then
  echo "Refusing to run against a non-local or unsupported database URL." >&2
  exit 1
fi
if [[ -n "${SUPABASE_TEST_URL:-}" && ! "$SUPABASE_TEST_URL" =~ ^http://(127[.]0[.]0[.]1|localhost):[0-9]{1,5}/?$ ]]; then
  echo "Refusing to reach a non-local test API." >&2
  exit 1
fi
unset PGHOSTADDR PGSERVICE PGSERVICEFILE

if [[ ! -f supabase/test/prod-baseline.sql ]]; then
  echo "Missing supabase/test/prod-baseline.sql — run:" >&2
  echo "  supabase db dump --linked -f supabase/test/prod-baseline.sql" >&2
  exit 1
fi

# Resolve psql: prefer system install, then Homebrew libpq (arm64 then Intel),
# then fall back to the supabase docker container.
DB_CONTAINER=""
if command -v psql &>/dev/null; then
  PSQL_BIN="psql"
elif [[ -x /opt/homebrew/opt/libpq/bin/psql ]]; then
  PSQL_BIN="/opt/homebrew/opt/libpq/bin/psql"
elif [[ -x /usr/local/opt/libpq/bin/psql ]]; then
  PSQL_BIN="/usr/local/opt/libpq/bin/psql"
else
  # Guard against docker not being installed before calling docker ps.
  if ! command -v docker >/dev/null; then
    echo "psql not found and docker is not installed. Install psql:" >&2
    echo "  brew install libpq && brew link --force libpq" >&2
    exit 1
  fi
  [[ "$DB_URL" == *@127.0.0.1:54322/postgres ]] || { echo "Install psql for custom ports." >&2; exit 1; }
  DB_CONTAINER=$(docker ps --filter name='^/supabase_db_my-landing$' --format '{{.Names}}')
  if [[ -z "$DB_CONTAINER" ]]; then
    echo "psql not found and no supabase DB container running. Install psql:" >&2
    echo "  brew install libpq && brew link --force libpq" >&2
    exit 1
  fi
  PSQL_BIN=""
fi

# run_psql: unified wrapper so all callers work identically regardless of
# whether we use a host psql or docker exec.
#
# Usage:
#   run_psql [extra psql flags] <<'SQL'  — for heredoc input
#   run_psql -f <file>                   — for file input
run_psql() {
  if [[ -n "$PSQL_BIN" ]]; then
    "$PSQL_BIN" -X "$DB_URL" -v ON_ERROR_STOP=1 -q "$@"
  else
    # Inside the container postgres listens on its default port (5432) via
    # unix socket — do NOT pass the external $DB_URL which uses 54322.
    if [[ "${1:-}" == "-f" ]]; then
      docker exec -i "$DB_CONTAINER" psql -U postgres -d postgres \
        -v ON_ERROR_STOP=1 -q < "$2"
    else
      docker exec -i "$DB_CONTAINER" psql -U postgres -d postgres \
        -v ON_ERROR_STOP=1 -q "$@"
    fi
  fi
}

echo "Resetting local test DB schema..."

# Drop and recreate the public schema (avoids replaying historical migrations
# that ALTER pre-existing tables and would fail against an empty DB).
# Storage schema lives in a separate schema and survives this reset.
# The scheduled-publishing and payment-report migrations register pg_cron jobs
# that call functions in `public` every minute or two; unschedule them first so
# a tick cannot race the DROP SCHEMA (the migration replay re-creates the jobs).
run_psql <<'SQL'
DO $$ BEGIN
  IF to_regclass('cron.job') IS NOT NULL THEN
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname IN ('inbox-assistant-tick', 'inquiry-follow-up-tick', 'publication-worker-tick', 'invoice-payment-report-tick', 'contract-signature-notification-tick');
  END IF;
END $$;
DROP SCHEMA IF EXISTS public CASCADE;
CREATE SCHEMA public;
GRANT ALL ON SCHEMA public TO postgres;
GRANT USAGE ON SCHEMA public TO anon;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA public TO service_role;
SQL

echo "Applying production schema baseline..."
run_psql -f supabase/test/prod-baseline.sql

echo "Applying local test grants..."
run_psql -f supabase/test/test-grants.sql

# Apply every content-engine-era migration: those whose YYYYMMDD prefix is on or
# after 2026-06-11 (when the engine schema starts layering on top of the baseline).
# Earlier migrations ALTER tables the baseline already created and must NOT replay.
# Date-bounding (rather than a fixed 20260611* glob) means later migrations — e.g.
# 20260613 funnel attribution, which adds inquiries.anonymous_session_id — are
# picked up automatically. Skips rollback/verify scripts; sorted for correct order.
CE_MIGRATION_FLOOR=20260611
shopt -s nullglob
COUNT=0
FILES=()
for f in $(printf '%s\n' supabase/migrations/*.sql | sort); do
  base=${f##*/}
  case "$base" in
    *_rollback.sql|*_verify.sql) continue ;;
  esac
  prefix=${base:0:8}
  [[ "$prefix" =~ ^[0-9]{8}$ ]] || continue
  (( 10#$prefix >= CE_MIGRATION_FLOOR )) || continue
  FILES+=("$f")
  (( COUNT++ )) || true
done

if [[ $COUNT -eq 0 ]]; then
  echo "No forward migrations found. Check the migration directory." >&2
  exit 1
fi

# Run verify scripts for the same content-engine-era migrations.
for f in $(printf '%s\n' supabase/migrations/*_verify.sql | sort); do
  base=${f##*/}
  prefix=${base:0:8}
  [[ "$prefix" =~ ^[0-9]{8}$ ]] || continue
  (( 10#$prefix >= CE_MIGRATION_FLOOR )) || continue
  FILES+=("$f")
done

FILES+=(docs/galleries/verify.sql supabase/test/portal-ownership.sql supabase/test/critical-schema.sql supabase/test/availability-access.sql)
FILES+=(supabase/test/crm-orchestration.sql)
# One connection avoids hundreds of handshakes on every test-file reset.
# Each migration retains its own transaction boundaries and error locations.
if [[ -n "$PSQL_BIN" ]]; then
  args=()
  for f in "${FILES[@]}"; do args+=(-f "$f"); done
  run_psql "${args[@]}"
else
  for f in "${FILES[@]}"; do run_psql -f "$f"; done
fi
# An old schema cache can answer a generic health check while migrations
# are still invisible. Probe a new, empty local table before any test writes.
if [[ -n "${SUPABASE_TEST_URL:-}" && -n "${SUPABASE_TEST_SERVICE_KEY:-}" ]]; then
  marker="test_ready_${RANDOM}_${RANDOM}"
  run_psql -c "create table public.$marker (id int primary key); alter table public.$marker enable row level security; grant select on public.$marker to service_role; notify pgrst, 'reload schema';"
  node --input-type=module - "$marker" <<'JS'
const url = new URL("/rest/v1/" + process.argv[2] + "?select=id", process.env.SUPABASE_TEST_URL);
const apikey = process.env.SUPABASE_TEST_SERVICE_KEY;
const headers = { apikey, Authorization: "Bearer " + apikey };
for (let attempt = 0; attempt < 30; attempt++) {
  const result = await fetch(url, { headers, redirect: "error", signal: AbortSignal.timeout(1500) }).catch(() => null);
  if (result?.ok && (await result.text()).trim() === "[]") process.exit(0);
  await new Promise(resolve => setTimeout(resolve, 250));
}
throw Error("Timed out waiting for the isolated PostgREST schema cache");
JS
else
  run_psql -c "notify pgrst, 'reload schema'"
fi
echo "test db ready (applied $COUNT content-engine migrations)"
