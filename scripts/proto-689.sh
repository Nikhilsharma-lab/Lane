#!/bin/zsh
# PROTOTYPE (#689), throwaway: resets this checkout's local test database, seeds Copperline plus the side panel's worst content
# and serves the app on http://localhost:3689 (next dev, so the direction picker shows). Made-up values only; nothing
# leaves this Mac. Sign in as priya.raman@copperline.example with copperline-local-proto-689, then press 1–4 (Baseline, Facts, Properties, Two subjects) (or pick in the bar at the bottom).
# SKIP_RESET=1 keeps the database from the last run. Ctrl+C stops the server.
set -euo pipefail
cd "$(dirname "$0")/.."
PORT=${PORT:-3689}
# The reset needs the test database placeholder; this worktree has no .env.test to supply it.
TEST_URL=postgresql://nikhilsharma@localhost:5432/lane_test

if [[ -z "${SKIP_RESET:-}" ]]; then
  DATABASE_URL="$TEST_URL" pnpm exec vitest run --config vitest.architecture.config.ts >/dev/null
  DB=$(DATABASE_URL="$TEST_URL" pnpm exec vitest run src/lib/env.test.ts 2>&1 | sed -nE 's/^\[test-setup\] (lane_test_[a-z0-9_]+) reset.*/\1/p' | head -1)
  [[ -n "$DB" ]] || { echo "Couldn't reset the local test database."; exit 1; }
  echo "$DB" > .proto-689-db
  URL="postgresql://nikhilsharma@localhost:5432/$DB"
  DATABASE_URL="$URL" LANE_DEMO_PASSWORD=copperline-local-proto-689 pnpm seed:demo local
  psql "$URL" -q -v ON_ERROR_STOP=1 -f scripts/proto-688-edge-cases.sql
  psql "$URL" -q -v ON_ERROR_STOP=1 -f scripts/proto-689-edge-cases.sql
else
  DB=$(cat .proto-689-db)
  URL="postgresql://nikhilsharma@localhost:5432/$DB"
fi
echo "Local database: $DB"
echo "Open http://localhost:$PORT and sign in as priya.raman@copperline.example / copperline-local-proto-689"

LANE_ENV_FILE=/dev/null DATABASE_URL="$URL" \
BETTER_AUTH_SECRET=any-made-up-local-value-of-32-characters BETTER_AUTH_URL="http://localhost:$PORT" \
NEXT_PUBLIC_APP_URL="http://localhost:$PORT" NEXT_PUBLIC_SUPABASE_URL=https://jznepeqghjixcrpuddym.supabase.co \
SUPABASE_SECRET_KEY=made-up ANTHROPIC_API_KEY=made-up TRIAGE_TOKEN_SECRET=made-up \
GOOGLE_CLIENT_ID=made-up GOOGLE_CLIENT_SECRET=made-up \
TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA NEXT_PUBLIC_TURNSTILE_SITE_KEY=1x00000000000000000000AA \
LANE_E2E_LOCAL_DATABASE=1 \
pnpm exec next dev -p "$PORT"
