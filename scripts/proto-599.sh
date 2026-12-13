#!/bin/zsh
# PROTOTYPE (#599), throwaway: resets this checkout's local test database, seeds a workspace with a few Requests and
# opens /proto-report-bug in four Playwright browsers, one per role (Admin, Member, Guest, Viewer). Press 1, 2, 3
# (or the picker) to switch versions; ↻ unfolds cards and brings bars back. Press Resume in the Playwright inspector when
# done: everything seeded is deleted.
# Optional: PROTO_599_SHOTS=<folder> takes screenshots of every version instead of pausing.
set -euo pipefail
cd "$(dirname "$0")/.."
PORT=${PORT:-3599}
LOCK=/Users/nikhilsharma/Documents/Work/lane-build-notes/e2e.lock
OUT=/Users/nikhilsharma/Documents/Work/lane-build-notes/599-proto

pnpm exec vitest run --config vitest.architecture.config.ts >/dev/null
DB=$(pnpm exec vitest run src/lib/env.test.ts 2>&1 | sed -nE 's/^\[test-setup\] (lane_test_[a-z0-9_]+) reset.*/\1/p' | head -1)
[[ -n "$DB" ]] || { echo "Couldn't reset the local test database."; exit 1; }
echo "Local database: $DB"

until mkdir "$LOCK" 2>/dev/null; do echo "Waiting for the shared browser lock…"; sleep 20; done
trap 'rm -rf "$LOCK"' EXIT
printf 'pid=%s\nticket=599 prototype\nworktree=%s\nport=%s\nstarted=%s\n' $$ "$PWD" "$PORT" "$(date '+%F %T')" > "$LOCK/owner"

HEADED=--headed
[[ -n "${PROTO_599_SHOTS:-}" ]] && HEADED=
LANE_E2E_ALLOW_REMOTE=1 LANE_E2E_LOCAL_DATABASE=1 \
DATABASE_URL="postgresql://nikhilsharma@localhost:5432/$DB" E2E_BASE_URL="http://localhost:$PORT" \
caffeinate -i pnpm exec playwright test e2e/proto-599-report-bug.spec.ts --project chromium --workers=1 $HEADED \
  --output="$OUT/pw-out" --reporter=line
