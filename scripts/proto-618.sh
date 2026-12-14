#!/bin/zsh
# PROTOTYPE (#618), throwaway: regenerates the candidate size sets and spacing scales from the local token library,
# resets this checkout's local test database, seeds a workspace of worst-case Requests and opens the Requests list in a
# Playwright browser, signed in as its Admin, with the sizes picker at the bottom (the #617 colours painted underneath).
# Click its buttons, or Alt+1 to Alt+3 for sizes, Alt+Shift+1 to Alt+Shift+4 for spacing, Alt+H for touch, Alt+L / Alt+D
# for light and dark. Click around the app freely; the sizes follow. Press Resume in the Playwright inspector when done:
# everything seeded is deleted.
# Optional: PROTO_618_SHOTS=<folder> takes screenshots of the main combinations on every screen instead of pausing.
set -euo pipefail
cd "$(dirname "$0")/.."
PORT=${PORT:-3618}
LOCK=/Users/nikhilsharma/Documents/Work/lane-build-notes/e2e.lock
OUT=/Users/nikhilsharma/Documents/Work/lane-build-notes/618-proto
LIBRARY=$(ls -d /Users/nikhilsharma/Documents/Work/*-1.32.9-tokens | head -1)

mkdir -p "$OUT"
node scripts/proto-618/sizes.mjs "$LIBRARY" src/app/proto-sizes/sizes.json
pnpm exec vitest run --config vitest.architecture.config.ts >/dev/null
DB=$(pnpm exec vitest run src/lib/env.test.ts 2>&1 | sed -nE 's/^\[test-setup\] (lane_test_[a-z0-9_]+) reset.*/\1/p' | head -1)
[[ -n "$DB" ]] || { echo "Couldn't reset the local test database."; exit 1; }
echo "Local database: $DB"

until mkdir "$LOCK" 2>/dev/null; do echo "Waiting for the shared browser lock…"; sleep 20; done
trap 'rm -rf "$LOCK"' EXIT
printf 'pid=%s\nticket=618 prototype\nworktree=%s\nport=%s\nstarted=%s\n' $$ "$PWD" "$PORT" "$(date '+%F %T')" > "$LOCK/owner"

HEADED=--headed
[[ -n "${PROTO_618_SHOTS:-}" ]] && HEADED=
LANE_E2E_ALLOW_REMOTE=1 LANE_E2E_LOCAL_DATABASE=1 \
DATABASE_URL="postgresql://nikhilsharma@localhost:5432/$DB" E2E_BASE_URL="http://localhost:$PORT" \
caffeinate -i pnpm exec playwright test e2e/proto-618-sizes.spec.ts --project chromium --workers=1 $HEADED \
  --output="$OUT/pw-out" --reporter=line
