# Deferred: platform

Part of `DEFERRED.md`, which lists every trigger. Its authority note applies here: a deferral is not approval to build it.

## AUTH SURFACE TOUCH — next time auth routes are modified

- **REWRITTEN for Better Auth (ADR 0008; increment 5; in production since the cutover on 2026-12-04).**
  Better Auth, inside Lane, is the authority for sign-in, sign-up, recovery, workspaces, memberships, roles and
  invitations. Future auth work configures it in `src/lib/auth-server.ts`, reaches it through Lane's browser auth
  client (`src/lib/auth-client.ts`) or a guarded Server Action, follows only return addresses `safeReturnAddress`
  keeps (`src/lib/auth-return-address.ts`), and takes its error words from `src/lib/auth-error-copy.ts`. It never adds
  a second membership, role or invitation table, invitation tokens of its own, or a parallel mailer. The Supabase-era
  paths (`safeRedirectPath`, local invite tokens, local membership, Resend invitations) were deleted on 2026-09-24;
  `/auth/callback` only redirects old links to `/`.

## E2E BRING-UP — Playwright uses Lane Staging

- **STAGING DEPLOYED; CUTOVER OPEN (2026-09-24):** the existing Lane Staging project was paused, not deleted.
  It was resumed; verified backups preceded canonical migrations `0013` and `0014`, and both were verified.
  Clerk runtime `8490730` is Ready at `https://lane-staging.vercel.app`. Fresh release checks passed:
  205 tests across 34 files, typecheck, lint, and build. Live private attachment upload/finalization,
  exact-byte download, and anonymous/cross-workspace denial passed. Live signup → test OTP → required
  workspace → PM label → Requests passed, with no profile before membership. Existing-org role onboarding,
  required-org interruption/reload, and two-workspace board/detail isolation passed live (4 tests including
  setup, 1.9m, exit 0). The emailed invitation was accepted in Clerk; automatic return to Lane after
  the hosted portal is the remaining invite gate. That Clerk evidence is historical: staging and then production
  moved to Better Auth on 2026-11-30 and 2026-12-04 (`docs/operations/better-auth-cutover.md`, cutover log #420).
- `playwright.config.ts` overlays `.env.staging.local` and unconditionally maps `STAGING_DATABASE_URL` to
  `DATABASE_URL` so production cannot leak into E2E. On 2026-09-24 Clerk's testing token and Backend API helpers made
  the disposable users and organizations; Better Auth increment 5 replaces them with a test-only Better Auth setup in
  `e2e/` (#399).
- **OPEN — port alignment.** `baseURL` is `localhost:3100` while `NEXT_PUBLIC_APP_URL` in staging
  env may still say `localhost:3000`. Trigger: if an e2e spec fails on invite-link or redirect
  assertions.

## CACHE COMPONENTS — when a later re-measure misses after the follow-up fixes, or Vercel Pro is bought

- **Cache Components / Partial Prefetching.** What: turn on Next.js 16's ready-made shell for every route, so
  each page shows its frame at once and fills in the rest. Why deferred: it is large and risky. It changes how
  every signed-in page reads the session, and how popups and tests behave. Build 9's live re-measure
  (2026-11-21, `main` 24e077e0, #291) found the server isn't where the time goes: every page renders in 140 ms
  or less and none of 150 loads was slow. The misses were in the browser (reads after the page arrives, phone code
  download, Clerk's form at the time), which Cache Components doesn't change. It would help only first paint on a
  returning desktop visit (0.51–0.62 s against 0.5 s, by about 0.1–0.2 s), and that miss is accepted for now.
  Trigger: a later re-measure still misses after the follow-up fixes (#366), or Vercel Pro is bought at the
  first-payment trigger. — speed plan #231, recorded by Build 1 (#256, #259), 2026-10-28; Build 9, Nikhil
  2026-11-21.

- **Accepted for now (Build 9, Nikhil 2026-11-21).** Returning desktop first paint 0.51–0.62 s on most pages
  (target 0.5 s; one trip to Tokyo plus the render, no small code fix). The first C, ⌘K or / pressed right after a
  first visit on a slow device (4× CPU, slow 4G): 1.81 s, 0.90 s and 0.88 s (target 0.1 s), because each window's
  code loads after the page; desktop meets the target and phones have no keyboard shortcuts. Trigger: a phone or
  tablet keyboard becomes a target, or Cache Components is turned on.

## PHONE FIRST-LOAD SIZE — on Nikhil's go for a code diet

- **Cut what phones download before a page is usable.** What: on a phone (4× CPU, slow 4G) usable time follows
  first-load size (about 8.2 ms per KB) and crosses 3.5 s at about 369 KB. On live (Build 9, 2026-11-21) the
  Requests list is 4.02 s, Intake 3.54 s, Impact 3.64 s and Settings 3.72–3.87 s (target 3.5 s; 4.3–5.8 s on
  2026-10-26). Meeting it needs about 63 KB off the Requests list, 45 KB off a Metric, 35 KB off Profile, 29 KB off
  Billing, 27 KB off Metrics, 17 KB off Impact and 5 KB off Intake, and about 30–40 KB of render-blocking CSS that
  carries other screens' styles (on screen 2.02–2.19 s against 2.0 s). Why deferred: it is a project, not a small
  fix; `inlineCss` and default chunking both made phones slower in Build 9's trials. Trigger: Nikhil's go, or phone
  visits become a real share of Speed Insights. — Build 9 (#291), Nikhil 2026-11-21.

## AFTER THE BETTER AUTH CUTOVER — when auth email or account changes outgrow the first version

- **Resend Pro ($20/mo).** What: move Lane's email from Resend Free (3,000 a month, 100 a day) to Pro (50,000 a
  month). Why deferred: on Better Auth, Lane sends every auth email itself, and the free plan fits
  the pilot. Auth email comes first: if Resend refuses a send, that day's Inbox email stops and auth email keeps
  trying. Nikhil approved no paid services before revenue. Trigger: about 70 sends a day on several days in a week,
  or Resend refuses a send, or the first payment, whichever comes first. Nikhil approves the purchase when it fires.
  — Decision: Better Auth architecture within the free pilot budget (#333), 2026-11-20.
- **Changing your account's email address.** What: let someone change their sign-in email from Settings → Profile,
  verified by a code sent to the new address. Why deferred: the email decides the Free Requests domain and which
  invitations can be accepted, so it needs its own careful flow; the first Better Auth account section has name,
  password, Google and signed-in devices only. Until then the change is made by hand. Trigger: the first person who
  asks. — #333, 2026-11-20.

## RADIX LAYER UPGRADE — when @radix-ui/react-dismissable-layer moves past 1.1.19, or Radix fixes Escape upstream

- **Lane patches Radix's dismissable layer** (`patches/@radix-ui__react-dismissable-layer@1.1.19.patch`, listed in
  `pnpm-workspace.yaml`; Nikhil's call, 2026-12-10, #551). Upstream, a layer listens for Escape only while it last
  rendered as the top one, and doesn't check again when the key comes. For a moment after a popup, picker or menu
  opened over another layer, the one underneath took Escape: the New Request composer closed under its metric popup
  or a property picker. The patch makes every layer listen from the start and act only if it is the top one when the
  key arrives. `e2e/popup-escape-over-popup.spec.ts` goes red without it.
- **The patch is pinned to 1.1.19**, so a Radix upgrade that moves this package fails `pnpm install` until it is
  redone. Then check the new version: 1.2.4 (2026-12-07) still has the gap. If it is fixed upstream, drop the patch
  and its `patchedDependencies` line; if not, redo it with `pnpm patch` and rerun that spec. Source: #551 diagnosis.

## STANDARD METRIC SWITCHES TABLE — the next migration that touches the Metrics library, with Nikhil's approval

- **`standard_metrics_switched_off` stays, unread.** Migration 0059 (#531) made it for the per-person Standard metric
  switches on Settings → Metrics. Nikhil removed the switches on 2026-12-12 (Settings → Metrics became Standard
  metrics and Custom metrics): the popup lists all seven Standard metrics to Members and Admins, and nothing reads or
  writes the table. Its rows, the schema file (`src/db/schema/standard-metric-switches.ts`) and the account deletion
  steps that clear it are unchanged. Dropping it needs its own migration, run on staging first, and Nikhil's approval;
  then remove the schema file and the deletion steps' rows for it. Trigger: the next migration that changes the
  Metrics library's tables, or a schema tidy before the first paying customer, whichever comes first.
