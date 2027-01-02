# Deferred: resolved

Part of `DEFERRED.md`, which lists every trigger. Its authority note applies here: a deferral is not approval to build it.

## PRE-GTM MUST-BUILD — board polish

- ~~**Status label/variant duplicated** across board and detail pages. Extract to one shared util so status
  styling lives in one place.~~ RESOLVED: `src/lib/request-status.ts` (`statusLabel`:1, `statusVariant`:10),
  imported by both board and detail pages (grep re-verified 2026-07-12). Commit f7df09e, merged dce3359 —
  "launch list items 6+7". Checkbox was never ticked; ledger caught up 2026-07-12. — Day 3 #4.
- ~~**Card hierarchy → reframed problem leads.** The card currently leads with the solution _title_ and buries
  the reframed _problem_. For a problem-first board, the problem leads; title is secondary.~~ RESOLVED:
  board card renders `req.reframedProblem` as the `font-medium` lead link with title secondary
  (`src/app/(app)/page.tsx:140-149`, "Reframed · " marker :161; re-verified 2026-07-12). Same commit
  f7df09e. Checkbox never ticked; ledger caught up 2026-07-12. — board design review.

> **Removed** (2026-06-26 build-or-delete verdicts):
> - ~~Green badge on board~~ — DELETED. Violates the one-signal rule; the former evergreen signal was reserved for the gate at the time, and the current interaction signature is raspberry.
> - ~~Redundant per-card status badge~~ — DELETED. Section header already states the status.

## PRE-LAUNCH — hard gate (built or deleted before first paying customer)

- ~~**Rate limiter is in-memory** (`Map`, leaks, resets on deploy). Swap to Upstash.~~ RESOLVED: swapped to
  Upstash Redis sliding window, per user (`Ratelimit.slidingWindow(5, "60 s")` + prefix `lane:ratelimit:ai`,
  `src/lib/rate-limit.ts:18-22`). It now fails closed: a missing KV env, a limiter that can't start, a Redis error
  and Upstash's own timeout answer (which reports success) all return `unavailable`, and the Intake gate refuses
  without calling the AI (`rate-limit.ts:17,27,36-38`; `runTriage` in `src/app/(app)/intake/actions.ts`). It was
  fail-open at 10 req/60s when first swapped. Mocked-Redis tests: `src/lib/rate-limit.test.ts` (9 tests). Commits
  3ad18fa, merged e368edc; fail-closed since fd687c0e. — Day 2 #5.
- ~~**N+1 queries on the detail page** (request + creator + assignee as 3 serial round-trips). Collapse to one
  query with LEFT JOINs. Perf — bites as request counts grow.~~ RESOLVED: collapsed to one aliased self-join
  query — `alias(profiles, "creator")` / `alias(profiles, "assignee")` + two `leftJoin`s
  (`src/app/(app)/requests/[id]/page.tsx:47-48,67-68`); the serial `// Get creator name` /
  `// Get assignee name` blocks are gone (grep: absent). Forge tests: `detail-query.test.ts` (6 tests).
  Merge 879b484 (branch feat/detail-nplus1). — Day 3 #3.
- ~~**Date hydration mismatch.** `toLocaleDateString()` renders in server locale on SSR, client locale after
  hydration → mismatch warning + date flash for cross-timezone teams. Format consistently or client-only.~~
  RESOLVED: locale pinned to `"en-US"` at `src/lib/relative-time.ts:11` and
  `settings/members/invite-row.tsx:74` (re-verified 2026-07-12). Commit 5f9dee1, merged 6f49888 —
  "launch list item 4". Checkbox never ticked; ledger caught up 2026-07-12. — Day 3 #8.
- ~~**HMAC signing reuses `SUPABASE_SECRET_KEY`.** Works (server-only) but a dedicated signing secret isolates
  concerns.~~ RESOLVED in code: commit 5819295 (2026-06-18, "security: decouple triage token signing from
  service-role key") — sign and verify both read the dedicated secret (`process.env.TRIAGE_TOKEN_SECRET`,
  `src/lib/triage-token.ts:32`), no fallback, loud throw on absence (`triage-token.ts:33-35`), forge-tested
  (`triage-token.test.ts:53-59` asserts the unset-throw). The entry predated the fix. Two operational
  residues filed below as OPEN items. — Day 2 gate-fix note.
- ~~**OPERATIONAL — generate `TRIAGE_TOKEN_SECRET` value into `.env.local`** (currently blank on the only
  machine; name-only check 2026-07-01). Intake-gate signing throws until it's set (`triage-token.ts:31-35`),
  so local intake/e2e can't run without it.~~ DONE at the 2026-07-11 env-fill sitting: 64-hex value
  generated (`openssl rand -hex 32`) and written; FILLED re-confirmed by name-only check 2026-07-12.
  — HMAC close-out recon, 2026-07-01; done 2026-07-11.
- ~~**OPERATIONAL — verify `TRIAGE_TOKEN_SECRET` is set in Vercel Production + Preview.** Commit 5819295's
  body ordered it set on 2026-06-18, but the repo cannot confirm dashboard state (INFERENCE only). Missing
  in prod = triage throws on the first real request post-deploy. Trigger: pre-launch dashboard-verification
  pass (alongside Vercel Pro / prod-staging split, Cluster 3).~~ VERIFIED 2026-07-20: Nikhil confirmed the
  dedicated secret is present in both Vercel Production and Preview. — HMAC close-out recon, 2026-07-01;
  closed 2026-07-20.
- ~~**Duplicate client/server validation** can drift. Point the client form at the same zod schema.~~
  RESOLVED: shared schema `src/lib/request-schema.ts` (zod only, client-importable) is now the single
  source for the intake form — server actions import it (`intake/actions.ts`), the client form wires it
  via `zodResolver` (`use-intake-form-fields.ts`), limits live in exported constants. And it WAS drifting: diagnosis
  found `saveRequest` inserted `editedProblemText` with NO server validation while the client showed a
  5000 cap — a forgeable-endpoint hole, closed in the same build (`editedProblemSchema.safeParse` before
  the insert). So this was build-plus-bugfix, not mere consolidation. 8 forge tests
  (`request-schema.test.ts`). Commits 4f52bae (build) + 25885dc (copy) + d6aba11 (merge). — Day 2 #10.
- ~~**Email confirmation — APP CODE READY; ACTIVATION + LIVE CHECK OPEN.**~~ RESOLVED 2026-07-12. Decision chain, kept for the trail:
  (1) Original: turned OFF for dev speed, decide before real users (Day 1 setup). (2) 2026-07-11:
  RESOLVED BY DECISION as not-required, premised on invite-only launch — code+project MATCH confirmed
  (`(auth)/actions.ts:63-83` immediate-redirect signup; `/auth/v1/settings` probe `mailer_autoconfirm:
  true`). (3) 2026-07-12: **SUPERSEDED** — signup stays OPEN (invite-only not enforced; probe showed
  `disable_signup: false`, /signup public), so the "if self-signup added" trigger below has FIRED and
  confirmation IS required for self-signup, with invited users exempt (vouched-for by the inviter).
  **Build shape** (from the (b) NEEDS-APP-LOGIC diagnosis — both creation paths are the same signUp
  today, `invite/[token]/page.tsx:82-86` funnels invitees into public /signup):
  - Invited path: `admin.createUser({ email_confirm: true })` after SERVER-SIDE invite verification
    against the invites table (pending / unexpired / email-match) — never trust the redirect param.
  - Self-signup path: pending-confirmation screen + `auth.resend()` (today's blind redirect would
    bounce an unconfirmed user to /login unexplained — `middleware.ts:47-51`).
  - Dashboard: enable "Confirm email" (flips `mailer_autoconfirm` off). Forge tests for the
    invite-verify branch.
  - Security note: requires importing the service client into app code, which `admin.ts:5-6`
    currently forbids ("NEVER import this from app or client code") — that guard must be consciously
    revisited at build time, not silently overridden.
    **IMPLEMENTED 2026-07-12:** ordinary signups pause on `/signup/check-email`, resend has a 60-second
    cooldown, callback destinations use the hardened internal-path validator, and only a pending,
    unexpired, server-verified invite with matching email can create a pre-confirmed account. Unit/forge
    coverage includes normal, transitional autoconfirm, valid invite, mismatched email, expired invite,
    resend, and encoded open-redirect cases. **LIVE VERIFIED:** production app URL corrected from the placeholder
    to `https://www.uselane.app` and redeployed; Supabase Site URL + callback allowlist confirmed; Confirm email
    enabled; real self-signup delivered and confirmed into onboarding; real server-verified invite bypassed
    confirmation, accepted, and reached the correct board.
- ~~**OPERATIONAL — provision custom SMTP (Resend or similar).**~~ RESOLVED 2026-07-12: Resend is connected
  to Supabase custom SMTP as `Lane <auth@uselane.app>`; delivery appears in Resend logs. SPF and DKIM are
  verified, `_dmarc.uselane.app` publicly resolves to `v=DMARC1; p=none;`, and tracking was not configured.
  Early test mail reached spam, so domain reputation and future custom Supabase Auth-domain alignment remain
  deliverability considerations, not blockers to the confirmation build.
- ~~**RLS is currently INERT as a defense.** Drizzle uses DATABASE_URL (postgres role) which bypasses RLS entirely.
  The PostgREST path blanket-denies all queries because `current_app_user_id()` uses the deprecated
  `request.jwt.claim.sub` (should be `request.jwt.claims::json->>'sub'`). Action-level guards
  (`requireActiveMember` / `requireOwnerOrAdmin`) are the **sole** tenant-isolation defense today.~~
  RESOLVED as verified-sufficient (2026-07-12): app-layer guards are now the sole — and only
  possible — defense, and the full sweep found them airtight. Evidence: (1) the app role literally
  bypasses RLS (`current_user = postgres`, `rolbypassrls = t` — catalog query), so RLS never engaged
  on app traffic; (2) with the Data API now disabled (see entry above), RLS has NO reachable surface
  at all; (3) every data path is guarded and org-scoped — identity from `auth.getUser()` inside the
  guards (`auth-guard.ts:8-75`), inserts stamp `auth.orgId`/`auth.userId`, mutations fetch-then-check
  (`requests/[id]/actions.ts:27`), notifications triple-scope (id+userId+orgId), pages scope or 404 —
  ZERO unscoped paths found; (4) 5 forged-orgId isolation tests run green in the suite. REMAINING
  The separate live two-account UI check is now RESOLVED: `e2e/workspace-isolation.spec.ts` creates fresh
  A/B accounts and workspaces, proves A can read its Request, and proves B cannot see it on the board or at
  its direct detail URL.
  — Danger-day isolation audit; verified-sufficient 2026-07-12.
- ~~**`completeOnboarding` one-workspace invariant.**~~ RESOLVED: closed by the bootstrap rework (PR #27).
  Two independent guards enforce the invariant: (1) bootstrap `IF FOUND THEN RETURN` early-return
  (`0005:28–37`) — if a profile exists, returns existing org_id, no workspace created (forge-tested:
  `src/app/(auth)/onboarding/onboarding-invitations.test.ts`, "leave out another person's, an expired, a
  cancelled, a declined and an accepted one, and a role that isn't Lane's" + "goes to / instead while another
  workspace is left"); (2) `profiles.id` PRIMARY KEY — concurrent race (two tabs submitting
  before either writes) hits a PK violation on the second INSERT, which is uncaught (the slug loop is the
  only EXCEPTION handler), aborting the entire function and rolling back the transaction including the org
  INSERT — no orphan workspace. The original entry predated the rework. — Danger-day action inventory.

## RLS BACKSTOP (PATH 1) — pre-GTM hardening pass

- ~~**Migrate `bootstrap_organization_membership` RPC → Drizzle transaction behind the guard.**~~
  **DONE** (PR #27, `completeOnboarding` calls bootstrap via Drizzle `sql` tag). Zero PostgREST
  app consumers remain (`grep -r "supabase.*from\|\.rpc(" src/app` — clean).

- ~~**Disable the PostgREST data API entirely + delete the 6 skipped RLS tests.**~~
  RESOLVED (2026-07-12): Data API disabled via dashboard and verified HARD-CLOSED by live probe —
  every `/rest/v1/*` endpoint returns 503 PGRST002 (schema-cache access revoked), including the REST
  root with the SECRET key, which had served the full OpenAPI table listing the same day. App
  unaffected: zero REST consumers in src (grep clean), all data access is Drizzle + pooler
  (`src/db/index.ts:14-30`); pooler sanity SELECT unchanged post-toggle. The 6 `skipIf(isLocalDb)`
  tests (former `isolation.test.ts:113-181`) deleted on branch feat/close-postgrest-rls — they
  exercised the now-nonexistent anon-key REST surface — purging the hardcoded test credentials that
  lived at :123-124 with them. Suite: 108 passed / 0 skipped. The 5 running forged-orgId tests are
  untouched. — pre-GTM hardening, 2026-07-12.

## LOW PRIORITY / maybe never

- ~~**Auth form DRY.** login/signup are ~95% duplicated. Only worth extracting _if_ a third auth screen
  (password reset) is added. Until then, two small files is fine.~~ RESOLVED: sign-in, sign-up and reset share one
  auth form and one code step (`src/components/auth/better-auth/`, increment 4, #376); increment 5 mounts them and
  deletes the duplicated files (#388). — Day 1 #6.

## #523 DEPLOYED TO PRODUCTION — when the Goal, Metrics and PRD release is live on production

- ~~**Drop the two-argument `request_measurement_ready(jsonb, text)`.** What: a migration that drops the old
  function, so readiness is only ever checked with the PRD. Why deferred: 0058 keeps it beside the four-argument
  one so 0058 can be applied before the new app is deployed. The app deployed before #523 calls the two-argument
  function on every pickup, and the new app calls only the four-argument one (`src/lib/request-transition.ts`).
  Trigger: #523 deployed to production, with Lane Staging dropping it first, as with every migration.~~ RESOLVED
  (2026-12-10, #544 part 4): the trigger fired when #523's build `877a8c17` was promoted to production at
  2026-12-10T08:42:25Z ([log](https://github.com/Nikhilsharma-lab/Lane/issues/544#issuecomment-7580381645)).
  `src/db/migrations/0061_drop_two_argument_measurement_ready.sql` drops it, without CASCADE (nothing calls it), and
  the release kit applies it after 0060: `rehearse`, then `apply` on Lane Staging, then production. Nikhil chose to
  drop it now, knowing that once production has 0061 its deployment can't roll back to a build before #523 (the #552
  hotfix included): their pickup calls the two-argument function. — Review of spec #523, Nikhil 2026-12-07.

---

## Resolved (kept for the trail)

- Request peek/preview — **BUILT 2026-10-21** (launch plan item 2.12, leftover build item L5). The deferral
  (ungated, needed Nikhil's explicit written decision; Plane's issue peek-overview as reference; trigger: a real
  need to view a Request without losing list place) was cleared by Nikhil in chat on 2026-10-21 ("build all"
  leftover items, `docs/superpowers/plans/2026-10-21-leftover-build-plan.md`, PR #63). Built as a non-modal
  preview on the Requests list (Space, J/K follow, Esc back to the row; below 1280px, phones and touch screens keep
  full-page navigation, #240 decision 2, Build 5 of #256),
  reusing the Request page's detail pane through a read-only `GET /api/requests/[id]`. Spec:
  `docs/superpowers/plans/2026-10-21-request-peek.md`. The inbox-pane notification form it was a prerequisite
  for stays deferred under NOTIFICATION AT-SCALE, whose primary trigger this fires (noted there).
- Gate bypass — client controlled `classification`. Fixed Day 3 morning (HMAC token). — Day 2 #1.
- `ensureWorkspace` as public server action; called 6×/submission. Fixed Day 3 morning + Day 4 morning. — Day 2 #2/#3, Day 3 #2.
- Prompt-injection surface. Fixed Day 3 morning (XML-tag wrapping). — Day 2 #6.
- Open redirect, input validation, cookie options, updatedAt trigger. Fixed Day 2 morning. — Day 1 #1/#2/#4/#5/#10.
- UUID validation (500 on bad URL), board limit. Fixed Day 4 morning. — Day 3 #1/#6.
- Slug collision in workspace bootstrap. Original entry described email-derived slugs + missing retry (Day 1 #9,
  Day 2 #4). Resolved by the bootstrap rework: slug now derives from workspace name (`actions.ts:44-48`), retry
  loop with numeric suffix + RAISE after 10 attempts (`migration 0005:39-55`), `organizations_slug_unique`
  constraint, forge test covers the `-1` case. The email-local-part derivation the entry described no longer exists.
- feat/board-per-group — connection-pool max 3→4 bump (acb8777). CLOSED STALE, not merged. The bump was sized
  "for parallel board queries", but main's board is a single query with in-memory grouping
  (`src/app/(app)/page.tsx:25-52`: one select with joins → per-status `filter` → done-cap `slice`) and
  `grep Promise.all src/app` → zero hits — the parallel workload the bump targeted was superseded and never
  landed. Pool tuning for a nonexistent workload → not needed (CLAUDE.md: default to no on unneeded change).
  Source: branch diff `src/db/index.ts` (`- max: 3` / `+ max: 4`) vs current main `src/db/index.ts:25`
  (`max: 3`). If pool sizing ever needs revisiting, do it against real observed load as a fresh decision —
  not by resurrecting this branch. — branch-backlog drain, 2026-07-01.
- ~~**Faint status pills overlap Request rows at 390px.**~~ (pre-launch, from #167's c902 screenshots: an apparent
  measurement copy of the status pills beneath the visible All/More controls.) RESOLVED by spec #715's #717
  (2026-12-30): the status filter is one Arc menu button at every width, and the pills, their measuring copy and the
  "N more" fold are gone (`tasks/status-menu.tsx`). Walked at 390, 768, 1024 and 1440 in light and dark.
