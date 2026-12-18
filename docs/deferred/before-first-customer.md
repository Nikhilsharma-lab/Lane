# Deferred: before the first paying customer

Part of `DEFERRED.md`, which lists every trigger. Its authority note applies here: a deferral is not approval to build it.

## UN-DEFERRED 2026-10-10 — optimistic UI on lifecycle transitions

- **Optimistic UI on lifecycle transitions.** Pick-up / mark-done wait for the full round-trip. useOptimistic
  (React 19) flips state instantly. On-brand "considered" feel. — Day 3 #7. Verdict: DEFER (rollback flicker
  would be visible against Tokyo latency; complexity over correctness at this stage).
  Trigger: after Tokyo co-location, if transitions still feel slow.
  **Un-deferred 2026-10-10:** "superfast" is a launch requirement (plan decision 8.4). It lands after the
  server is co-located with the database, as a layout-level pending-mutation overlay that clears only when
  the server rows show the change or the action fails (plan Phase 1b, item 1.5), which is what removes the
  flicker the original verdict feared.

## PRE-LAUNCH — hard gate (built or deleted before first paying customer)

- **Faint status pills overlap Request rows at 390px.** Settled local c902 screenshots in Light and Dark show an apparent measurement copy beneath the visible All/More controls, overlapping the first rows. StatusPills, its toolbar CSS and Arc ChipGroup are unchanged from f638, and #167 has no CSS delta; this is source-equality evidence, not a separately reproduced baseline browser result. Reproduce and resolve in the pre-launch visual pass, retaining keyboard and overflow behavior. Evidence: `390-light-requests-settled.png` and `390-dark-requests-settled.png` in the safe #167 evidence archive referenced by `docs/testing/main-compatibility.md`. Design-contract checks do not establish visual approval.
- **A failed second read-state toggle can expose a stale Inbox row.** On the same mounted visit, mark an unread FYI read successfully, then fail mark unread before dispatch: saved state stays read but the row shows unread with the error toast. `notification-read-state.begin` replaces the confirmed patch, and `rollback` removes its replacement; count-only reconciliation cannot repair the stale row. These read-state/list modules and the relevant adapter sequence are unchanged from main f638; #167 changes navigation/session guards, not this overlay owner. Repair as a focused Inbox-state increment before first paying customer, with production regressions covering prior confirmed state and separate list/count refresh ordering; do not restore a whole stale snapshot or add automatic replay. Source: #167 compatibility check, c902f6c8, October28, actual1440/light local app; no production observation. Evidence: docs/testing/main-compatibility.md and external lane-spec-167-inbox-rollback-diagnosis.md / inbox-scope-assessment.md. The original red remains. After the diagnostic context closed, the saved-read FYI was correctly absent from a fresh Inbox, so planned ordinary unread retry/mobile-read checks remain unverified; no hidden state restoration/direct setup write was used.
- **Mobile Label picker overflow and checked-mark contrast.** Before launch, repair keyboard-focus
  horizontal scrolling that clips label names at 390px (Available labels inner width 198px,
  content 274px, `scrollLeft` 76px), and white/near-white checked strokes in light mode.
  Reproduced on #173 `fb9b554` and accepted baseline `9bb6171`; the picker/CSS/Arc checkbox
  are unchanged by catalogue reconciliation. Deferred from #173 to keep that increment scoped;
  verify keyboard, full names and checked-state contrast in both themes after repair.
  Source: `/private/tmp/lane-spec-173-browser-evidence.md`, settled runs5–7 and
  `/private/tmp/lane-spec-173-acceptance/run7-baseline/` (2026-10-25). Functional #173 checks
  pass; this is not visual approval.
- **Board pagination — OPEN, DEFERRED POST-GTM (trigger below → exempt from the hard GTM gate).**
  Re-scoped 2026-07-12; the original text ("only a `.limit(100)` safety cap") was stale. Current state
  (re-checked with #272, Build 5.1 of #256): `loadRequestList` (`src/lib/data/requests.ts`) reads every
  Open and In progress Request up to `MAX_REQUESTS_QUERY = 200`, with the note "Showing the latest 200
  Requests." past it, plus the latest `DONE_PAGE_SIZE = 50` finished ones (Done, Measuring, Closed) and
  each finished status's full count. The list shows 25 per group with a Show more per group; a finished
  group's Show more pages older finished Requests through `/api/requests/done` (cursor), so finished work
  is no longer capped. What's absent: a cursor for _active_ Requests past the 200 cap (they stop
  displaying, and the Open and In progress counts stop at what's loaded). Decision: DEFER — Lane
  launches invite-only to early design teams whose active boards are dozens, not hundreds; the failure mode at the cap is graceful (oldest
  items stop displaying, no crash) on a board where stale requests get closed; building cursor
  pagination now solves a scale problem that only appears at customer volume launch won't have (YAGNI).
  Trigger: any workspace exceeds ~120 active (Open + In-Progress) requests, OR the first
  enterprise-scale customer — whichever first (a threshold visible in advance, not a surprise at 200).
  — Day 3 #6; re-scoped + deferred 2026-07-12.

> Infra pre-launch items (staging/prod split, Supabase Pro, Vercel Pro, custom domain, cross-workspace RLS
> verification) live in CLAUDE.md's "BEFORE FIRST PAYING CUSTOMER" section. Same gate governs both lists.

## BILLING SWITCHED ON — when LANE_BILLING_ENFORCED is turned on, or before the first payment

- **Deleting a workspace leaves its payment records at Stripe.** What: the manual deletion procedure
  (`docs/operations/account-deletion/delete-a-workspace.md` §4) deletes the workspace's rows, `workspace_billing` included, but doesn't
  cancel its Stripe subscription or delete its Stripe customer record. Why deferred: billing is off, so no workspace
  has a subscription and nothing is charged. Trigger: `LANE_BILLING_ENFORCED` is turned on, or before the first
  payment, whichever comes first; add the Stripe steps to §4 then. — Nikhil, this session, 2026-11-26.
- **Whether a billing card shows once billing is enforced.** What: decide whether Lane shows a card about Free
  Requests once `LANE_BILLING_ENFORCED` is on, and if so which Arc item. Arc's Usage meter fits a Request count. Arc's
  Trial banner doesn't: it counts down days, Lane's 4 Free Requests have no time limit, and `GLOSSARY.md` says to
  avoid "Trial". Why deferred: during beta nothing is charged and nothing is blocked, so a card would have nothing
  true to say, and the Announcement bar is Lane's only beta note. Trigger: `LANE_BILLING_ENFORCED` is turned on, or
  before the first payment. — [#596](https://github.com/Nikhilsharma-lab/Lane/issues/596), Nikhil, 2026-12-13.
- **Requests filed during beta use up Free Requests.** What: Free Requests are counted during beta, so a busy beta
  workspace can have 0 left and be unable to create new Requests the day billing turns on. Decide, before switching,
  what such a workspace is told and whether its count stands. Why deferred: nothing is enforced during
  beta. Trigger: `LANE_BILLING_ENFORCED` is turned on, or before the first payment.
  — [#596](https://github.com/Nikhilsharma-lab/Lane/issues/596), Nikhil, 2026-12-13.
- **Lane's pricing after beta.** What: decide and build Lane's pricing when beta ends: seats and free seats, the
  seat minimum, how Free Requests fit with seats, what running out does, and whether Viewers stay free or everyone
  is billed. Start from [Lane's pricing model after beta](https://github.com/Nikhilsharma-lab/Lane/issues/653),
  which holds Nikhil's leanings (Viewers free, or everyone billed, Linear-style),
  [When beta ends: what an existing workspace sees, and when it must pay](https://github.com/Nikhilsharma-lab/Lane/issues/655),
  [Ask for a seat](https://github.com/Nikhilsharma-lab/Lane/issues/654) and
  [the pricing research](https://github.com/Nikhilsharma-lab/Lane/issues/649). Why deferred: the Viewer spec
  (#660) changed no price, seat count or constant; Viewers stay free and Admins and Members stay paid seats.
  Trigger: `LANE_BILLING_ENFORCED` is turned on, or before the first payment.
  — [#660](https://github.com/Nikhilsharma-lab/Lane/issues/660), Nikhil, 2026-12-18.
