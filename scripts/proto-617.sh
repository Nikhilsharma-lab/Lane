#!/bin/zsh
# PROTOTYPE (#617), throwaway: regenerates the candidate palettes from the local token library, resets this checkout's
# local test database, seeds a workspace of worst-case Requests and opens the Requests list in a Playwright browser,
# signed in as its Admin, with the colour picker at the bottom. Use it (or Alt+1 to Alt+5, Alt+L, Alt+D) to switch palette and theme, and its
# screen buttons to jump between Requests, a Request, New Request, Profile and the specimen. Click around the app
# freely; the colours follow. Press Resume in the Playwright inspector when done: everything seeded is deleted.
# Optional: PROTO_617_SHOTS=<folder> takes screenshots of every palette, theme and screen instead of pausing.
set -euo pipefail
cd "$(dirname "$0")/.."
PORT=${PORT:-3617}
LOCK=/Users/nikhilsharma/Documents/Work/lane-build-notes/e2e.lock
OUT=/Users/nikhilsharma/Documents/Work/lane-build-notes/617-proto
LIBRARY=$(ls -d /Users/nikhilsharma/Documents/Work/Lane/*-1.32.9-tokens | head -1)

mkdir -p "$OUT"
node scripts/proto-617/palette.mjs "$LIBRARY" "$OUT" | head -1
pnpm exec vitest run --config vitest.architecture.config.ts >/dev/null
DB=$(pnpm exec vitest run src/lib/env.test.ts 2>&1 | sed -nE 's/^\[test-setup\] (lane_test_[a-z0-9_]+) reset.*/\1/p' | head -1)
[[ -n "$DB" ]] || { echo "Couldn't reset the local test database."; exit 1; }
echo "Local database: $DB"

until mkdir "$LOCK" 2>/dev/null; do echo "Waiting for the shared browser lock…"; sleep 20; done
trap 'rm -rf "$LOCK"' EXIT
printf 'pid=%s\nticket=617 prototype\nworktree=%s\nport=%s\nstarted=%s\n' $$ "$PWD" "$PORT" "$(date '+%F %T')" > "$LOCK/owner"

HEADED=--headed
[[ -n "${PROTO_617_SHOTS:-}" ]] && HEADED=
LANE_E2E_ALLOW_REMOTE=1 LANE_E2E_LOCAL_DATABASE=1 \
DATABASE_URL="postgresql://nikhilsharma@localhost:5432/$DB" E2E_BASE_URL="http://localhost:$PORT" \
caffeinate -i pnpm exec playwright test e2e/proto-617-colours.spec.ts --project chromium --workers=1 $HEADED \
  --output="$OUT/pw-out" --reporter=line
