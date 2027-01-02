#!/usr/bin/env bash
# #579: the Playwright specs CI runs (.github/workflows/test.yml, job "e2e"), the same way on a Mac or a Linux runner.
#
#   scripts/e2e/ci-specs.sh [more Playwright arguments]
#
# The app runs on this checkout's own local lane_test_* database (reset first, as `pnpm test` resets it), with
# LANE_E2E_LOCAL_DATABASE=1 and made-up values only: no .env.local value and nothing from the shell reaches it except
# PATH and HOME. Without KV, the AI gate's check and rate limit run on their local stand-ins
# (src/lib/ai-review-stand-in.ts), so nothing calls Anthropic, Upstash, Resend or Supabase.
# docs/agents/local-browser-checks.md §7.
#
# DATABASE_URL     the local server, as in .env.test (default: .env.test's), e.g. postgresql://postgres@localhost:5432/lane_test
# E2E_PORT         the app's port (default 3100); nothing may be listening there
# LANE_E2E_CHANGED_SINCE  a git ref (CI: the pull request's base). Each spec of the set that differs from it then runs
#                  three more times, so a spec that passes by timing fails on the change that brings it in (#697's retro)
# LANE_E2E_START=1 builds, then serves the production build with `next start`, as CI does (default: `next dev`)
# LANE_E2E_OUTPUT  Playwright's output folder (default test-results)
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

SPECS=(
  e2e/instant-create.spec.ts
  e2e/composer-opens-as-its-code-arrives.spec.ts
  e2e/request-list-follow-ups.spec.ts
  e2e/request-list-create-follow-up.spec.ts
  e2e/request-journey-current.spec.ts
  e2e/intake-unclear.spec.ts
  # #637: with LANE_BUG_REPORTS off (below), the half that checks no role has the Report a bug row.
  e2e/report-a-bug.spec.ts
  # #639: the same off half for the beta bar: the note alone on four pages, and dismissal surviving a reload.
  e2e/beta-bar.spec.ts
  # Typing in an older goal's Current value as the Metrics library arrives keeps what was typed.
  e2e/edit-goal-as-metrics-arrive.spec.ts
  # #697: the reading column's section headings are one size, weight and line height, on the page and in the preview.
  e2e/request-section-headings.spec.ts
  # #699: the bar's Close Request waits for the due date, and its jump scrolls the column, not the frame.
  e2e/request-bar-close-jump.spec.ts
  # #700: on touch the row's controls, a popup's Close and the comment count take a full tap; a tap leaves no hover.
  e2e/touch-targets.spec.ts
  # #701: the preview's error names the Request by its code and reads it again once the connection is back.
  e2e/request-preview-offline.spec.ts
  # #721: the comment box is pinned to the column's foot at 1440 and 640, sticky inside Activity below, above the keyboard.
  e2e/request-activity-column.spec.ts
)
port="${E2E_PORT:-3100}"
base="http://localhost:$port"

# Every name the app or the harness reads (.env.example), set here, so .env.local can't fill one in: dotenv and Next
# leave a name that is already set alone, even when it's empty.
madeup=(
  NEXT_TELEMETRY_DISABLED=1
  LANE_E2E_ALLOW_REMOTE=1
  LANE_E2E_LOCAL_DATABASE=1
  LANE_E2E_START="${LANE_E2E_START:-}"
  E2E_BASE_URL="$base"
  BETTER_AUTH_URL="$base"
  NEXT_PUBLIC_APP_URL="$base"
  BETTER_AUTH_SECRET=made-up-ci-value-of-at-least-32-characters
  # Lane Staging's address, which e2e/helpers/safety.ts pins. Only a file upload would use it, and the secret is made up.
  NEXT_PUBLIC_SUPABASE_URL=https://jznepeqghjixcrpuddym.supabase.co
  SUPABASE_SECRET_KEY=made-up
  ANTHROPIC_API_KEY=made-up
  TRIAGE_TOKEN_SECRET=made-up-ci-triage-secret
  GOOGLE_CLIENT_ID=made-up
  GOOGLE_CLIENT_SECRET=made-up
  # Cloudflare's published always-pass test keys (playwright.config.ts gives the app the same).
  TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA
  NEXT_PUBLIC_TURNSTILE_SITE_KEY=1x00000000000000000000AA
  KV_REST_API_URL=
  KV_REST_API_TOKEN=
  RESEND_API_KEY=
  LANE_AUTH_EMAIL_FROM=
  LANE_EMAIL_FROM=
  CRON_SECRET=
  DATABASE_SSL_CA=
  LANE_ALLOW_HOSTED_DB=
  LANE_BILLING_ENFORCED=
  LANE_BUG_REPORTS=
  LANE_GITHUB_ISSUES_TOKEN=
  LANE_EMAIL_DELIVERY=
  LANE_NOTIFICATIONS_CUTOFF=
  LANE_SERVER_TIMING_HEADER=
  LANE_SLACK_DELIVERY=
  LANE_SLACK_TOKEN_KEY=
  SLACK_CLIENT_ID=
  SLACK_CLIENT_SECRET=
  STRIPE_SECRET_KEY=
  STRIPE_WEBHOOK_SECRET=
  STRIPE_PRICE_YEARLY=
  STRIPE_PRICE_MONTHLY=
  STRIPE_FOUNDING_COUPON=
  NEXT_PUBLIC_SENTRY_DSN=
  STAGING_DATABASE_URL=
)
clean() { env -i PATH="$PATH" HOME="$HOME" CI="${CI:-}" "${madeup[@]}" "$@"; }

started=$SECONDS
step() { printf '\n[ci-specs] %s (%ss)\n' "$1" $((SECONDS - started)); }

step "reset this checkout's local test database"
url="$(node --no-warnings scripts/e2e/checkout-database.mts)"
placeholder="${url%/*}/lane_test"
clean DATABASE_URL="$placeholder" pnpm exec vitest run src/lib/env.test.ts

if [[ "${LANE_E2E_START:-}" == 1 ]]; then
  step "production build"
  clean DATABASE_URL="$url" LANE_ENV_FILE=/dev/null pnpm build
fi

step "Playwright: ${SPECS[*]}"
clean DATABASE_URL="$url" pnpm exec playwright test "${SPECS[@]}" --workers=1 \
  --output="${LANE_E2E_OUTPUT:-test-results}" "$@"

if [[ -n "${LANE_E2E_CHANGED_SINCE:-}" ]]; then
  changed=()
  while IFS= read -r spec; do
    if [[ " ${SPECS[*]} " == *" $spec "* ]]; then changed+=("$spec"); fi
  done < <(git diff --name-only --diff-filter=d "$LANE_E2E_CHANGED_SINCE"...HEAD -- 'e2e/*.spec.ts')
  if ((${#changed[@]})); then
    step "Playwright, three more times, the specs this change touches: ${changed[*]}"
    clean DATABASE_URL="$url" pnpm exec playwright test "${changed[@]}" --workers=1 --repeat-each=3 \
      --output="${LANE_E2E_OUTPUT:-test-results}/changed" "$@"
  fi
fi
step "done"
