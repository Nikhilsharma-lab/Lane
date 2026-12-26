# Shared Claude / Codex handoff

## December 26: follow-up rows and group counts line up, and the offline line, the guide's footer and the phone menu stop covering or shifting the page (#702), built; its PR is open

Issue [#702](https://github.com/Nikhilsharma-lab/Lane/issues/702), the last of the seven bug PRs from #685. Branch
`fix/702-alignment-and-overlays` (on `530cbec8`), in an agent worktree. Nikhil's calls on L9 and L12 and the R5
finding are in [the issue's comment](https://github.com/Nikhilsharma-lab/Lane/issues/702#issuecomment-8066072436).
Notes, run scripts, walk logs and screenshots: `~/Documents/Work/lane-build-notes/702/`.

- **Built:**
  - **L8:** a nested follow-up's ↳ mark has a column of its own beside the Triage row's first line, so the name, the
    title and the meta line start at one edge.
  - **L11:** while Open's header holds its +, every other group header keeps the +'s width free, so every count ends at
    one edge. The list's loading placeholder draws a count bar ending there too (the Admin and Member shape; a Viewer,
    who has no +, sees the loaded counts 36px further right, 44px on touch).
  - **L9 (Nikhil's call):** while the beta note shows, the offline line sits just below it (CSS anchor positioning);
    without the note, or in a browser without anchor positioning, it stays at the top. On a phone it sits over the
    middle of the page bar, which was accepted.
  - **L12 (Nikhil's call):** at 640px and below, File your first Request takes a full-width row of its own under the
    guide's other buttons, which share the row above. Intake's guide (no File button) keeps one row.
  - **R5 (finding):** not the scroll lock. Before #696 the phone bar was 9px wider than the pane, and opening More
    actions scrolled the page area 9px sideways; #696 fixed it. This adds a regression check only.
- **Checked locally:** typecheck, lint, biome, `design:check` and `bundle:check` pass. Each new e2e check was red on
  `main`'s code and is green (follow-ups, beta bar on the production build, first run at 390, the phone pane). Walked
  on Copperline as Priya, Hannah and Omar, light and dark, 390 / 768 / 1024 / 1440, reduced motion, on the production
  build. The Mac slept through the full unit suite and the CI e2e set (lid closed, on battery): every failure was a
  timeout and changed between runs, so CI's `test` and `e2e` jobs are the word on those.
- **Not done:** a physical phone, WebKit, and the Lane Staging check after merge.
- **Next:** review and merge the PR, check on Lane Staging, then production takes the seven bug PRs at Nikhil's word.

## December 24: the Project's empty line offers New Request, the preview's skeleton keeps the side panel's place, and its error names the Request (#701), built; its PR is open

Issue [#701](https://github.com/Nikhilsharma-lab/Lane/issues/701), the fifth of the seven bug PRs from #685. Branch
`fix/701-empty-project-peek-skeleton-error` (on `53771238`), in an agent worktree. Notes, run scripts, suite logs and
before/after screenshots: `~/Documents/Work/lane-build-notes/701/`.

- **Built:**
  - **L4:** an empty Project page's line ("No Requests in this Project yet") offers New Request, into that Project, to
    Admins and Members; a Viewer gets the heading alone, with no button and no "Create a Request" sentence. The
    other empty lines ("No Requests without a Project", "No Requests yet") are unchanged.
  - **P3:** where the loaded preview docks the side panel (`dockPanel`, unless folded with `]`), its skeleton draws
    the panel's box, so the reading column stays the same width when the Request lands (1440: 483px before and
    after; on `main` 803px, then 483px). The Inbox preview, which doesn't dock, is unchanged.
  - **P5:** the preview's error bar names the Request by its code (the list's row, or the Inbox item, which now passes
    its `requestNumber`), falling back to "Request" as the loaded bar does; the error uses `CircleAlert`, the icon of
    Lane's error pages; and an `online` event reads the Request again, with no Try again (which stays for other
    failures).
- **Checked locally:** typecheck, lint, biome, `design:check`, the full unit suite (5,249 passed, 1 skipped),
  `bundle:check`, and the CI e2e set on the production build with the new `e2e/request-preview-offline.spec.ts`
  (now in it). `request-rows-and-empty-lines-empty-lines.spec.ts` (Admin, Member, Viewer on the empty Project) and
  `frame-loading.spec.ts` (the column's width, skeleton to loaded) were extended and pass; both new checks were red on
  `main`'s code. Walked on Copperline as Priya (Admin), Hannah (Member) and Omar (Viewer), light and dark, 390 / 768 /
  1024 / 1440, reduced motion, by keyboard (Tab to New Request, Enter opens the composer, Escape returns focus).
- **Not done:** a physical phone or any WebKit run, and the Lane Staging check after merge.
- **Next:** review and merge the PR, check on Lane Staging after merge, then the next bug PR from #685.

## December 23: rows, popups and the Conversation link take a finger; single-choice menus read as radios (#700), built; its PR is open

Issue [#700](https://github.com/Nikhilsharma-lab/Lane/issues/700), the fourth of the seven bug PRs from #685. Branch
`fix/700-touch-targets-and-radios` (on `decb9bda`), in an agent worktree. Notes, the run script, walk logs and
before/after screenshots: `~/Documents/Work/lane-build-notes/700/`.

- **Built:**
  - **L5:** the row's and the group header's hover fills sit in `@media (hover: hover)`, so a tapped row isn't left
    grey on a phone.
  - **L6:** on touch the row's checkbox, status and priority glyphs and assignee keep their size and take a 44px tap
    through an invisible extension (`--touch-target`, #631's pattern). Nikhil's call on #700: where two controls sat
    closer than that, touch opens the gap so no extension reaches another control. On the Triage row the glyphs sit
    28px apart and the meta line sits 2px lower; on the line row the glyphs clear the title link and the assignee
    clears its neighbours. The meta line's clip box reaches past the line by the extensions (padding that negative
    margins cancel), in place of the `overflow-clip-margin` first proposed: Safari has none, and Chromium takes no
    `calc()` in it. With a mouse nothing moves.
  - **P4:** the centred dialog's Close (640px and wider) takes the touch tap through a Lane class on the desktop
    `ArcDialogContent` (`adaptive-dialog.tsx`, `popup.module.css`). The phone sheet's Close was already 44px; the
    issue's selector change was dropped (Nikhil's call on #700).
  - **R6:** "Conversation (n)" takes the touch tap.
  - **L10:** Arc `context-menu`'s `checked` items are `menuitemradio`, as `dropdown-menu` does; no Lane menu is
    multi-choice. Ledger: `arc-source-hashes.json`, `arc-sources/log-touch-targets.md`.
- **Checked locally:** typecheck, lint, biome, `design:check`, the full unit suite, `bundle:check`, the CI e2e set with
  the new `e2e/touch-targets.spec.ts` (now in it; red on `main`'s code), and the four specs whose `menuitemcheckbox`
  became `menuitemradio` (except `perf-mark-done`, which needs a perf target). Walked as Admin, Member and Viewer,
  light and dark, 390 / 768 / 1024 / 1440 on touch and 1440 with a mouse, reduced motion; the popups (Keyboard
  shortcuts, New Request, Edit Request, the side panel's, Report a bug, Invite people) at 1024 on touch; the row
  menu's Priority radios by keyboard.
- **Not done:** Copperline (the walk used the e2e helpers' rows), a physical phone or any WebKit run (only Chromium is
  installed), and the Lane Staging check after merge.
- **Next:** review and merge the PR, check on Lane Staging after merge, then the next bug PR from #685.

## December 23: `main` released twice to Lane Staging and production (#727, #730), no migration

Written on 2026-12-24 from the two release tickets' logs, by the session that built #697; neither release had an
entry here. Both were deploy-only, at Nikhil's go-ahead in chat, run by Claude, each build passing a
`--build-env LANE_BUILD_COMMIT` (#724).

- **#727, `5b2f0dba`:** carries #696, #697 and what merged with them. Record: `lane-build-notes/release-main-2026-12-23/`.
  Staging `dpl_GYonkkAikSxtdX38h89uRTXKm8tW`, production `dpl_4vaW4KrP3CtnvBQnLKK46c7E7uEK` (promoted 09:19 UTC).
- **#730, `b65f5133`:** carries #699 (#729) and #697's follow-ups (#728). Record:
  `lane-build-notes/release-main-2026-12-23b/`. Staging `dpl_ALmAsZ7AgfPvbLqmhhStewDmD4v6`, production
  `dpl_GuYLGcbhhXFYrpupRKEg6oYTFikn` (promoted 10:24 UTC). Rollback for both environments is #727's build.
- **Both environments serve `b65f5133` at 0066.** `main` is one PR ahead: #731, a spec-only fix.
- **#685 said production takes the seven bug PRs in one release.** Three of them (#696, #697, #699) are there already,
  by these two go-aheads.

## December 23: #697's follow-ups, built at Nikhil's word; merged and released

#697 merged as #723 (`5b2f0dba`). Nikhil then asked for the points found outside it to be fixed. Merged as #728
(`b65f5133`) and released in #730; the branch and its worktree are gone. Notes and screenshots:
`~/Documents/Work/lane-build-notes/697/follow-ups/`.

- **Built:**
  - Activity writes a morning time as "07:26": Arc's Timeline formats the hour as two digits (an Arc edit, in the
    ledger).
  - `.sectionHeading` sets its line height (`--text-base--line-height`), so section headings are 24px tall on the page
    as in the preview. Chosen without asking: the line height that goes with the heading's size.
  - The five date pickers that passed the literal `"en-GB"` take `DATE_LOCALE`.
  - `e2e/request-section-headings.spec.ts` is in the CI set, and compares line height too.
  - The beta bar no longer reports a hydration mismatch with reduced motion on: Arc's Announcement bar takes reduced
    motion after hydration (an Arc edit, in the ledger).
- **Checked locally:** typecheck, lint, `design:check`, the touched unit tests, the kept e2e spec, and a walk as
  Admin, Member and Viewer, light and dark, 390 to 1440, with reduced motion (no hydration warning in the app's log).
  The full unit suite and the CI e2e set are left to the PR's CI.
- **The spec's race, fixed after the merge (#731, `e33ca9ed`):** #728 merged with its `e2e` job red. The new spec
  waited only for the Activity heading, which the loading placeholder also draws, so it could measure a heading as it
  was swapped. It now waits for the loaded Activity. A spec-only change: no release needed.
- **On Lane Staging:** #730's release ran `request-section-headings` there on `b65f5133`, and it passed.
- **Next:** #698, then the rest of #685's order.

## December 23: the bar says when Close Request opens, and its jump scrolls only the column (#699), built; its PR is open

Issue [#699](https://github.com/Nikhilsharma-lab/Lane/issues/699), the third of the seven bug PRs from #685. Branch
`fix/699-close-opens-on` (on `5b2f0dba`), in an agent worktree. Notes, the run scripts and before/after
screenshots: `~/Documents/Work/lane-build-notes/699/`.

- **Built:**
  - On a Measuring Request before its result is due, the Requester's bar reads "Close opens on ‹date›" in the waiting
    line's style, with no button (under the title below 1080px, as the waiting line does). From the due date it is
    Close Request, as before. The date comes from `closeOpensOn` in `src/lib/request-journey.ts`, which the Journey's
    "Opens on" now reads too, so the two can't disagree.
  - The bar's jump (`jumpTo`, `detail-next-step.tsx`) scrolls only the box that scrolls the Journey's button: the
    reading column from 640px up, the pane's content area on a phone (where the column grows with the page). It used
    `scrollIntoView`, which also scrolled the shell (clipped, so the frame, bar and beta note slid up 45px).
- **Checked locally:** typecheck, lint, biome, `design:check`, the full unit suite (5,247 passed), the CI e2e set
  with the new `e2e/request-bar-close-jump.spec.ts` (now in it; red on `main`'s code). Walked as Admin (the
  Requester), Member and Viewer, light and dark, 390 to 1440, reduced motion, the jump by keyboard (Enter opens the
  form, Escape returns focus to the Journey's Close Request), on the e2e helpers' rows (not Copperline).
- **Not done:** the Inbox preview walk (same component as the page's bar), a physical phone, and the Lane Staging
  check after merge.
- **Found outside #699, not fixed (for Nikhil, on the issue):** the bar still offers Close Request when the Journey
  greys it for "There is no agreed goal to measure against."; the state line's Conversation jump
  (`detail-properties.tsx`) still uses `scrollIntoView`, so it can move the frame the same way.
- **Next:** review and merge the PR, check on Lane Staging after merge, then the next bug PR from #685.

## December 23: one section heading style, and Activity's dates (#697), built; merged and released

Issue [#697](https://github.com/Nikhilsharma-lab/Lane/issues/697), the second of the seven bug PRs from #685. Branch
`fix/697-reading-column-headings` (on `ef35c7db`), in the worktree `.claude/worktrees/697-reading-column-headings`,
pushed with its PR open at Nikhil's word. Notes, the walk script and before/after screenshots:
`~/Documents/Work/lane-build-notes/697/`.

- **Built:**
  - **R3:** every section heading in the reading column takes `.sectionHeading` (`detail.module.css`): 16px, weight
    500, on the page and in the preview. "PRD or brief" and "No measurable impact" were 20px at 600, and "Problem to
    solve" 14px. The three `.heading` rules that repeated the style are gone. The rule is in
    `docs/design-system/request-pane-composition.md`.
  - **R4:** Activity passes `DATE_LOCALE` (`en-GB`, `src/lib/dates.ts`) to Arc's Timeline: "Tuesday 15 December" and
    "19:09". Arc's `timeline.tsx` is unchanged.
- **Checked locally:** typecheck, lint, `design:check`, the full unit suite (5,242 passed), and the new
  `e2e/request-section-headings.spec.ts`, which fails on `main`'s code. Walked as Admin, Member and Viewer, light and
  dark, 390 to 1440, with reduced motion, on the e2e helpers' own rows (not Copperline).
- **Not done:** the CI e2e set locally (`scripts/e2e/ci-specs.sh`; the PR's CI runs it), a keyboard walk (no focus
  code changed), the Inbox's preview (the list's preview is the same component), and the Lane Staging check after
  merge. Files, Design and Iterations headings are held by the unit test only.
- **Found outside #697, not fixed (for Nikhil, on the issue):**
  - Activity writes a morning time as "7:26", where Lane's other dates write "07:26". Arc's Timeline formats the hour,
    so padding it means editing Arc's file.
  - Section headings are 22.4px tall on the page and 24px in the preview: `.sectionHeading` sets no line height. The
    same on `main`.
  - `DATE_LOCALE` is used by Activity only; five other Arc date components still pass the literal `"en-GB"`.
  - The new e2e spec is not in the CI set; the unit test is what guards this in CI.
  - A hydration warning in the app's log under reduced motion, on `main` too; it appears to come from the beta bar.
- **Since:** merged as #723 (`5b2f0dba`) and released in #727; all five points above were fixed in #728.

## December 23: Bug reports are on in production (#641)

`LANE_BUG_REPORTS=1` (a Config) on Lane's Production, after #641's staging checks and with the privacy policy's Bug
report lines live there (effective 15 December 2026). `07f368d8` rebuilt with it as `dpl_EZUQNNumKjeAA1g4TEZbjsMDNtM5`,
checked without the domain, promoted; the switch-off build `dpl_QXU3KePyo8vLrkDGqA84vqGsNfxa` is the rollback.
Nikhil's report from production filed as `lane-bug-reports#10` with `bug-report` and no `staging`, the note in a code
block and a screenshot link to production's project; he accepted it. Lane Staging has had reports on since
2026-12-18. `docs/operations/bug-reports.md` records both switches and how to turn one off.

- **Found:** every report so far said "Lane build: `local`": a release's CLI deploy of a `git archive` has no
  `VERCEL_GIT_COMMIT_SHA`. #724 has each release pass `--build-env LANE_BUILD_COMMIT=<sha>`; the release wizards
  in `lane-build-notes` do from now on.

## December 23: `main` released to production (0061–0066, Guest retires)

Release ticket #713 (go-ahead in chat, recorded on it), kit and record in
`lane-build-notes/release-production-2026-12-23/`, run by Nikhil as one wizard (`release-production.sh`). Production
went from `877a8c17` at 0060 to `07f368d8`, the build Lane Staging passed in #707, at 0066. It closes #582's
production half and #670's production steps.

- **Found first: production was down.** Its Supabase project (free plan) had been paused for inactivity: the project's
  host stopped resolving, the pooler answered `tenant/user postgres.<ref> not found`, and every database read failed
  (`/api/auth/get-session` 500, so no sign-in). Nikhil resumed it from the dashboard. Supabase pauses free projects
  after about a week of low activity; Pro projects aren't paused. Undecided: Pro, or keeping traffic up.
- **Two kits, in this order:** 0061–0064 with the 2026-12-16 kit (`bb5ece2b`), which rehearses only to 0064; then the
  Guest script; then 0065 and 0066 with main's kit. main's kit rehearses to 0066, which refuses while a Guest row is
  left, and the Guest script can't run before 0062 (it deletes from `request_subscriptions`).
- **Migrated:** export `lane-production-2026-12-23T06-40-12-331Z` (45 rows, 2 files), 0061–0064 (0062 backfilled 2
  Requests; 0064 found 0 saved Where choices); export `…T06-58-40-496Z`, 0065; deploy; export `…T07-33-59-284Z`, 0066
  (pre-check all 0). At 0066 with nothing missing; `check-blanks` passed at 0064 and at 0066.
- **Guests:** none on production. The dry run found no Guest, Guest invitation or Guest submission; nothing deleted.
- **Deployed:** `dpl_QXU3KePyo8vLrkDGqA84vqGsNfxa`, checked without the domain, promoted. Bug reports stay off
  (#641's production half). No rollback past 0066.
- **Checked:** Nikhil, signed in: no Guest submission or "waiting to be taken on" on Requests, none on a Request,
  Invite people offers Admin, Member, Viewer. The e2e harness refuses production; the Viewer's half was walked on
  staging on this build. Exports tracked for deletion by 2027-01-20 in #709.

## December 22: `main` released to Lane Staging with #660's rollout (Guest deleted, 0065, 0066)

Release ticket #707 (go-ahead in chat, recorded on it), kit and record in
`lane-build-notes/release-main-2026-12-22/`. Lane Staging went from `4fcb7351` to `main` at `07f368d8` (#706's
merge), in #670's order. Production wasn't touched: it still serves `877a8c17` at 0060.

- **Guests deleted (Nikhil, `1-guests.sh`):** 7 Guests in 7 workspaces, 0 Guest invitations, 4 Guest submissions (3
  waiting, 1 taken on), 0 attachment files, all test data; the dry run after found nothing. Copperline's Omar and his
  two Requests went with them; `pnpm seed:demo` after 0066 brings them back as a Viewer's.
- **Deployed (Claude):** `dpl_6DsBEWgUA27kcKYnXYaGuKxRtF7F`, checked without the domain, then promoted; Bug reports
  stay on. No new env name.
- **Migrated (Nikhil, `3-migrate.sh`):** export `lane-staging-2026-12-22T09-17-06-323Z`, rehearsed, 0065; a fresh
  export `lane-staging-2026-12-22T09-26-55-275Z`, rehearsed, 0066 (its pre-check: 0 Guest submissions, members and
  invitations). Staging is at 0066 with nothing missing; `check-blanks` passed. From here a rollback can't reach
  `4fcb7351` (runbook 11.5): fix forward.
- **Checks (`07f368d8`):** on staging, #670's walk (`release-walk-707`: no Guest column, member or invitation; the
  invite offers Admin, Member, Viewer; no Guest or taken-on wording on the list or a Request; a Member comments),
  `workspace-roles-viewer` (comments with a mention, subscribed, subscribed by a first mention, changes nothing),
  `comment-mentions` and `request-list-follow-ups`. Locally, `scripts/e2e/ci-specs.sh` with `LANE_E2E_START=1` plus
  `request-move-coordination`: 19 passed, 4 skipped (the Bug-reports-on halves).
- **Exports:** the four staging exports kept (2026-12-11, 2026-12-16, and these two) are tracked for deletion by their
  day 28 in #709 (#550 is closed).
- **Not run on staging, by design:** `request-journey-current` and `request-list-create-follow-up` release or close
  Requests, which outlive their workspace's delete there; `report-a-bug`'s switch-off half expects Bug reports off;
  `edit-goal-as-metrics-arrive`, `composer-opens-as-its-code-arrives`, `instant-create` and `request-move-coordination`
  hold a read, a chunk or a save by the local build's own identifiers (`instant-create`'s `compiledActionId` reads the
  local manifest: on staging its hold never matched, while the save itself went through). All are in the local run above.
- **Left over, fixed in #711:** the Same problem actions still refused with "Guests can’t link Requests in this
  workspace." A Viewer gets guardCanChange's own refusal; only someone outside the workspace saw it, and now sees
  "Request unavailable."
- **Production:** released the next day (#713, above).

## December 22: names give way last (#696), built; its PR is open

Issue [#696](https://github.com/Nikhilsharma-lab/Lane/issues/696), the first of the seven bug PRs from #685. Branch
`fix/696-names-give-way-last` (on `4c6c64ad`), in the worktree `.claude/worktrees/696-names-give-way-last`, pushed
with its PR open at Nikhil's word. Notes, walk scripts and before/after screenshots:
`~/Documents/Work/lane-build-notes/696/`.

- **Built:**
  - **L1, L2:** a Triage row's pill is drawn whole or left off the meta line, and the due tag leads the pills.
    The pill that folds a Request's follow-ups is a control, so it is drawn before the due tag and shows only its
    count and chevron in Triage rows (PR #708's first CI run dropped it off the line, and the fold couldn't be
    clicked).
  - **P2:** in a preview 560px wide or less, Copy link, Copy code and Subscribe fold into More actions; at 440px or
    less the stepper's count goes too.
  - **R1:** the page bar's trail gives up the workspace's name, then the Project's, never the code. A crumb with no
    room for two letters is hidden whole. This replaces #269's A126 order.
  - **P7:** the waiting line is never cut: two lines in the bar, and under the title below a 1080px window.
  - **Phones (Nikhil asked, 2026-12-22):** Edit Request and Delete are in the page bar's More actions at 640px and
    below, so an Admin's Open Request bar no longer spills and shows its whole code. Closing either dialog hands
    focus back to More actions.
  - The rules are in `docs/design-system/request-pane-composition.md`.
- **Nikhil chose (2026-12-22):** the due tag leads, and P7's under-the-title line.
- **Chosen without asking, for Nikhil to confirm or reverse:**
  - Edit Request and Delete show as icons in a main area 800px wide or less, which includes a 1024px window.
  - The preview's count is hidden at 440px or less, which includes the list's preview at 1024 and 768.
  - The Project pill keeps its own 144px cap, so a long Project name still ends in "…".
- **Checked locally:** typecheck, lint, `design:check`, the full unit suite (5,228 passed, before the review fixes;
  the two touched folders since), and the three specs the issue names plus `frame-sidebar-menus` and
  `request-pane-finish`. Walked as Admin, Member and Viewer, light and dark, 390 to 1440, keyboard, reduced motion.
- **L2's due-tag check runs only on a local database:** a released Request can't be deleted on Lane Staging, so check
  the due tag by eye there after merge.
- **Found outside #696, not fixed (for Nikhil):**
  - On a 390px touch phone "LAN-5" still ends in "…" beside Close Request (11px short; 41px at 360). The same on
    `main`. Nothing is left to fold there but the panel toggle.
  - Under `next dev`, `request-rows-and-empty-lines-empty-lines.spec.ts` failed twice in its first run after the
    server started (once at the URL check after Clear all, once at `data-pressed`), and passed 8 other runs; the
    pair passes 3 of 3 on `main` and on the branch. `frame-sidebar-menus` failed once at the sidebar's name tooltip
    and passed alone.
- **Next:** review and merge the PR, check on Lane Staging after merge, then #697.

## December 18: the Request page reads its Journey, Same problem and Reviews through GET read routes

Nikhil approved (after #682's latency write-up) moving the three reads the Request page sends as it opens off Server
Actions. Branch `fix/request-page-read-routes`, from `main` with #682 merged in. Three new read-only routes, recorded
as an extension of decision 8.15 in `docs/superpowers/plans/2026-10-10-mvp-launch-linear.md` (decision 15, item 1.16).
No table, AI call or cron job.

- `GET /api/requests/[id]/journey`, `/same-problem` and `/reviews`, each `?org=`, through `authorizeReadRoute` like
  the other read routes: private, no-store; 401 signed out, 400 without a workspace, 403 a forged or stale one, 404 a
  Request the person can't see, 500 a failed read. Loaders: `readRequestJourneyFor`, `readSameProblemFor`,
  `readReviewsFor` in `src/lib/data/`. The Server Actions `readRequestJourney`, `readSameProblem` and `readReviews`
  are gone; tests read through the routes (`src/test/request-part-route.ts`), and e2e helpers watch or hold the GET
  (`e2e/helpers/request-part-read.ts`).
- The browser reads them with `readRequestPart` (`src/components/requests/request-part-read.ts`).
- Why: Next sends Server Actions one at a time, so a Subscribe or a Priority pressed as a Request opened waited behind
  these reads (1.3–2.6 s on Lane Staging), and a Reload accepted from #682's prompt could drop it unsent.

## December 18: spec #660 built (the Viewer is the one free role, and Guest retires); rollout waits for Nikhil

Built on `feat/660-viewer-one-free-role`, draft PR #683. Tickets #661–#669 are merged into it. Lane has three roles,
Admin, Member and Viewer; a Viewer may comment; nobody files for free, so Guest submissions, taking them on and
"Waiting to be taken on" are gone from the app.

- **Not yet run on Lane Staging or production:** Migrations 0065 (a Viewer's comment subscribes them) and 0066 (drops
  the Guest-only schema; refuses while any Guest row is left), and the Guest delete script (`scripts/guests/`, see
  its README).
- **Rollout is #670, waiting for Nikhil.** In each environment, staging first: the delete script as a dry run, then
  with `--delete`; deploy; export; 0065; export; 0066.
- **The demo seed** (`pnpm seed:demo`, December 17 below) has three roles now: Omar Haddad is a Viewer, and the two
  Requests he filed as a Guest are filed by Members with a Goal (Hannah's SSO, Mei's VAT invoices). It writes none of
  the three dropped columns, so it runs only on a database at 0066. `scripts/seed/demo-write.test.ts` runs it against
  the test database in a transaction it rolls back. Copperline on Lane Staging was seeded on December 17 with Omar as
  a Guest: the delete script will remove his membership and those two Requests there, and a refresh after 0066 brings
  them back in their new form.
- **Open items.**
  - Two e2e specs outside the CI set need real Resend keys to run: `workspace-roles-admin-and-member` and
    `workspace-roles-server-refusals`.
  - The delete script keeps a former Guest's `delivery_log` and `standard_metrics_switched_off` rows.
  - The Terms effective date was left at 4 December 2026, at Nikhil's word.

## December 18: leaving the page while a change is saving asks first

A probe on Lane Staging (2026-12-17) found a reload right after Subscribe or a Priority change could lose the change
or show the old state. Branch `fix/pending-save-unload`. No new route, table, AI call or cron job.

- **Fix.** The pending-mutations store counts every action `useOptimisticAction` and `useOptimisticBatch` track, and
  comments still sending (`saving()`); the provider asks before the page goes (beforeunload) while any is.
  Staying lets the save land. A workspace switch during a save is refused with intake's existing message.
- **What it doesn't fix.** Next sends Server Actions one at a time. The Request page's own reads
  (`readRequestJourney`, `readSameProblem`, `readReviews`) are Server Actions sent as it opens, so a save pressed
  then waits in the browser behind them; pressing Reload in the prompt still drops it. Moving those reads to GET read
  routes (as decision 8.15 did for search, reviewers and notifications) needs Nikhil's approval for new routes.
- **Latency on Lane Staging.** Functions run in `hnd1` beside the Tokyo database (`vercel.json` overrides the
  dashboard's `iad1`), in both projects. A request from India takes about 0.35–0.45 s warm and about 2.3 s after ten
  idle minutes; the database part is a few milliseconds. A save pressed as the page opens waits behind up to three
  reads first, which with a cold instance gives the 1.3–2.6 s measured.
- Spec: `e2e/pending-save-reload.spec.ts`, which needs `LANE_E2E_DB_DELAY_MS` (skipped otherwise, so not in CI).

## December 17: a demo workspace for Lane Staging (`pnpm seed:demo`)

Nikhil asked for believable data in place of hand-typed "test request" placeholders, on Lane Staging so colleagues
see it too. Branch `chore/demo-workspace-seed`. No schema, route or app change; `tsx` became a dev dependency.

- `pnpm seed:demo local|staging` (`scripts/seed/demo-workspace.ts`) makes "Copperline", a made-up B2B SaaS company
  for finance teams: 8 made-up people in all four roles (`@copperline.example`, Inbox delivery Off, one shared
  password printed at the end), 4 Projects, 4 labels, 9 metrics, and 25 Requests across all five statuses with 33
  comments, PRD links, Guest submissions, a follow-up, releases and closing results. One transaction; refuses
  production and a second run. Goals are checked with the app's own schema; releases and closings are built with
  its own `releaseWindow` / `agreedResult`.
- `staging` reads the main checkout's `.env.staging.local` itself. Nikhil runs it; real accounts join by invitation
  from the made-up Admin (Priya Raman).
- To start over, delete the workspace with `docs/operations/account-deletion/delete-a-workspace.md` (released and
  Closed Requests refuse an ordinary delete), then its made-up profiles.
- Seeded on Lane Staging on December 17, at Nikhil's request; the old "Migration better auth" workspace was deleted.
  Nikhil asks for a refresh when he wants one, and the agent does it then: delete Copperline (find it by
  `priya.raman@copperline.example`, who is its Admin), delete the 8 `@copperline.example` profiles, run
  `pnpm seed:demo staging`, and give him the new password (or keep the old one with `LANE_DEMO_PASSWORD`).

## December 16: `main` (#630 Notifications, #645 its retro) merged into spec #631's integration branch

Merged into `feat/631-requests-redesign-bug-reports` so PR #656 stops conflicting. No new route, table, AI call or cron
job beyond what #630 brought.

- **Subscribe (#621)** leaves the Conversation's heading for the Request bar's tools, a bell named "Subscribe" or
  "Unsubscribe" beside Copy link and Copy code, on the page and in the preview (`subscribe-button.tsx` is now a
  `useSubscription` hook and the button). On phones it folds into More actions with the copy tools, so the bar still
  fits at 390 and the trail at 1024. **Mentions (#623)** stay in the Conversation's comment box (now a combobox);
  #631's specs that named it a textbox now name the combobox.
- Conflicts: the Arc sources log (both sides' entries, by date) and `request-preview-load-ahead.spec.ts` (#631's one
  reading column, with #630's combobox). `current-scope.md` names Subscribe in both bars.
- **Checks.** `pnpm typecheck`, `design:check`, lint, `biome ci`, the full `pnpm test` (5,249 passed), `pnpm test:ui`
  (1,812) and `bundle:check` pass. On a production build and the local database: every `request-*` spec,
  `report-a-bug` and `beta-bar` (switch on and off), `offline-stays-in-lane`, the snapshot specs, `comment-mentions`,
  `notification-settings`, `unsubscribe`, `inbox-polish` and the CI set pass. No snapshot was re-recorded.

## December 16: spec #631's code review fixes

Branch `ticket/631-review-fixes`, from `feat/631-requests-redesign-bug-reports` at 95674428 (all nine tickets in). No
PR; one commit per fix. No new route, table, AI call or cron job.

- **List panes.** The side panel docks beside the preview only where the list's area keeps more than 680px beside it
  (Nikhil, 2026-12-16): at 1079, 1080 and 1256 the preview stays and the panel opens in the popup; 1280 and 1440 dock.
  The panel never takes width when no preview shows. The 320px width is the theme's `--lane-side-panel-width`, and
  the 1080px dock width `PANEL_DOCK_WIDTH` (`side-panel-dock.ts`, which now holds `usePanelDocks`).
- **Rows** name the Requester as the side panel's card does (a taken-on Guest submission's Member, "Former member" once
  they've left). `requests.ts`'s shared columns moved to `request-read-columns.ts` and `request-detail-outline.ts`.
- **Offline regression.** Closing a row's menu hands focus back to its row and a move keeps focus there; the preview
  following it counted as navigation, so it cancelled the pick up and dropped its toast. The list now calls
  `previewFollows` (`request-navigation.ts`).
- **Bug reports.** The flood limit counts only reports that filed; File lists only screenshots whose stored record (not
  the browser) says PNG, JPEG or WebP of 10 MB at most (coordinator, 2026-12-16); the issue drops `User agent`;
  the popup picks its Alert by the failure's `kind`; the switch is read once; deletion takes closed reports from 60
  days; `close-bug-reports.yml` skips quietly without its secret; the issues token's dates are in
  `docs/operations/bug-reports.md` (rotate by 1 December 2027, #646).
- **Touch.** On a coarse pointer controls look 28/32/36px, sidebar and menu rows 36px, icon buttons 32px; each tap
  target keeps 44px through an invisible extension (`--lane-touch-target`, `0px` with a mouse) and rows sit that far
  apart. Sidebar rows, the filter icons and context menu rows lose their visible 44px rules
  (`arc-sources/log-touch-targets.md`). Other components' own 44px touch rules (the Request bar's buttons, the
  comment box, the Inbox toggle, the status views) are unchanged.
- **Also:** one stepper component (`sequence-stepper.tsx`); one fold hook factory; three redundant page phone rules
  removed (measured at 390 with touch: no visible field changed); `lane-theme.test.mjs` names no source; DESIGN.md's
  localStorage line.
- **Item 11.** `request-metric-popup-phone`: #634 swapped the retired `--space-24` (96px) for `--space-16`, now 56px,
  under the Add view's 65px actions bar, so the Name field stopped behind it; fixed in `metric-popup.module.css`.
  `request-rows-and-empty-lines-empty-lines`: #634's compact sizes fit All and "6 more" at 390, so the spec now taps at
  320 (where no pill fits) and taps the trigger on screen.
- **Checks.** `pnpm typecheck`, `pnpm design:check`, `pnpm lint` and the full `pnpm test` (5,018 passed) pass. On a
  production build and the local database: every `request-*` spec, `offline-stays-in-lane`, `beta-bar` and
  `report-a-bug` (switch on and off), `frame-sidebar-menus`, `row-identity-system`, `selection-controls` and
  `theme-parity` pass. `request-preview-beside-list` now measures the list on screen (a streamed copy), and
  `request-rows-and-empty-lines-rows` waits for its chips (it failed 1 run in 5). No snapshot was re-recorded. Walked:
  the list at 1440 (panel docked), 1256 and 1080 (preview, panel in the popup); coarse pointer at 1024 and 390
  (sidebar rows 36px, toolbar icons 32px, menu rows 36px, each reaching 44px; 1440 with a mouse unchanged).
- **For Nikhil.** (1) Touch menu rows are 36px (the library has no touch menu row; they follow the sidebar's). (2) On
  touch the sidebar opens an 8px gap between rows and section groups, so its rows don't overlap. (3) The status views and other components' own visible 44px touch rules are left as they were.

## December 15: #636, the Requests list in the Triage layout (spec #631)

Branch `ticket/636-requests-list`, from `feat/631-requests-redesign-bug-reports` (#635 in). No PR: the integration
PR follows the tickets. No new route, table, AI call or cron job.

- **Source.** The same licensed Inbox triage derivation as #635, fetched again through the Arc MCP (hashes unchanged);
  the row and page-rule adaptations are in `docs/design-system/arc-sources/log-beta-bar.md`. Nothing from
  `prototype/597-requests-list`.
- **Rows** (`request-row.tsx`, `layout="triage"`, `request-triage-row.module.css`): the Requester's avatar; name, LAN-n
  and the age; the title; status, priority, Project, the pills, the blocked badge and the assignee. Folded on a wide
  list they are today's one-line rows. Nesting, the menu and the row's name are unchanged.
- **Panes** (`list-panes.ts`, `use-list-panes.ts`): the preview beside the list while the list's area (measured, less
  a docked panel) is wider than 680px; the side panel docks beside the preview from a 1080px window, else the popup.
  The 1280px fine-pointer gate is gone from the list (the Inbox keeps it).
- **Focus drives the preview** (`usePreviewTarget`): first Request on arrival, the focused row's after; a click
  previews, Enter opens. Space and the toolbar's button fold the preview (the panel with it), ] the panel alone; both
  are kept per browser (`lane:request-preview`, and #635's `lane:request-side-panel`). Esc only closes a form in the
  preview or clears checked rows. The preview's bar leads with the stepper (`previewStep`, each Request once).
- **Also:** the preview's column takes the page's section gaps and rules (the tabbed preview's no-gap overrides went).
  The panel toggle answers ] only for its own view, since the router keeps a page hidden after Back.
- **Found on the way:** a click on a row's checkbox or pill leaves the preview where it is; the list keeps its last width while
  hidden (search, a kept page); a stored preview copy's fresh read waits out the rest, so a held J reads only where it
  stops; a preview of 560px or less moves the waiting line under the title; the list's loading placeholder takes the
  Triage shape.
- **Checks.** `list-panes.test.ts`, `request-grid-keys` (Space, ], Esc), `list-view-model-follow-ups` (the stepper),
  `request-peek-memory`, `app-frame`. `request-preview-beside-list` and `request-list-follow-ups` rewritten;
  `request-preview-load-ahead`, `request-rows-and-empty-lines-*`, `request-move-coordination` and six list specs outside
  `request-*` follow the preview. Every `request-*` spec passes on a production build except
  `request-metric-popup-phone`, which fails on the base too. Walked as all four roles at 1440 / 1024 / 768 / 390, light
  and dark (`lane-build-notes/636/walk`): no sideways scroll; three panes at 1440, list and preview with the popup panel
  at 1024 and 768 (the sidebar folds at 880), the list alone at 390.
- **Snapshots re-recorded** (production build): `row-identity-system`'s `request-row-{light,dark}-{desktop,mobile}`, and
  `theme-parity/baseline.json` (the list page gains the preview's samples; none changed).
- **For Nikhil.** (1) Arc's rule counts a docked panel out of the list's area, so a window of about 1080–1255px
  (with the 256px sidebar) shows the list alone until ] folds the panel; 1024 shows list and preview. (2) Beside the
  preview the list is 312–360px, so the status views sit in "N more". (3) Rows name `creatorName`: a Guest submission a
  Member took on still names the Guest. (4) Draft strings: "Hide/Show preview", "Preview hidden/shown." (5)
  `offline-stays-in-lane` (outside `request-*`) now fails: offline, Pick up from the row menu of the previewed Request
  tries to load a popup's code and shows no offline toast. `list-remembers-place`'s placeholder test, `first-run`,
  `requests-first-load-code` and two `sign-in` tests fail on the base too.

## December 15: #635, the Request page in the Inbox layout (spec #631)

Branch `ticket/635-request-page`, from `feat/631-requests-redesign-bug-reports` (#632–#634 and #637–#640 in). No PR:
the integration PR follows the tickets. No new route, table, AI call or cron job.

- **Source.** Arc Pro `inbox-triage` with `screen-shell`, retrieved through the Arc MCP; the six original SHA-256s and
  every adaptation are in `docs/design-system/arc-sources/log-beta-bar.md`. A licensed derivation: nothing installed,
  `ScreenShell` not mounted, nothing from `prototype/598-request-page`.
- **One view at two widths.** `RequestDetailView` is the bar (`detail-strip.tsx`), one reading column and the side
  panel (`detail-side-panel.tsx`). The preview and the Inbox's preview drop their tabs for the same column and open
  the side panel in the popup; their place and opening rules are unchanged (#636). `request-pane-tabs.tsx`,
  `request-pane-header.tsx` and the Properties drawer are gone. The column now also shows Activity on the page.
- **Bar.** Back, the stepper ("29 of 32"; a deep link or reload steps through the list's default order, streamed by
  `loadDefaultRequestOrder`), the next step (`detail-next-step.tsx`) and the toggle. Waiting lines as approved on PR
  #642, with "Waiting for someone to …" when nobody is named or they have left.
- **Side panel.** `loadRequestSidePanel` (`seeable`; tests for all four roles): the card, `DetailProperties`,
  Follow-up of / Follow-ups, five other Requests. The page reads it in its render; `GET /api/requests/[id]` carries
  it. Docked from a 1080px window; ] folds it, kept in `localStorage` (`lane:request-side-panel`, Lane's first use).
- **Docs.** `request-pane-composition.md` rewritten; the surfaces table notes the retired tabs.
- **Checks.** `request-side-panel.test.ts` and `request-default-order.test.ts` (database), `request-page-bar.test.ts`
  (what each reader is offered), `request-sequence` and `request-detail-keys` (deep link, ]), and
  `e2e/request-page-inbox-layout.spec.ts`. All `request-*` specs pass on the local database except two that fail on
  the base commit too: `request-metric-popup-phone` (Add keeps the field in sight) and `request-rows-and-empty-lines-
  empty-lines` (the status "more" menu tap). Walked as all four roles at 1440 / 1024 / 768 / 390, light and dark
  (`lane-build-notes/635/walk`): no sideways scroll, the code stays whole, the popup at 1024 and 768 and the sheet at 390.
- **Snapshots re-recorded** (production build): `row-identity-system`'s four comment-row baselines, and
  `theme-parity/baseline.json`'s request-detail link sample (Back to Requests now shows at every width).
- **For Nikhil.** The bar's next step reaches Record release and Close Request by opening the Journey's own form.
  Mark Done and Record release go in the bar only for the assignee; anyone else reads the waiting line, and Status in
  the panel and the Journey still offer them as before. Two draft strings beyond PR #642: "Waiting on ‹Requester› to
  close it" (Done with No measurable impact) and the panel's name "Details" (toggle "Show/Hide details", popup title);
  "Other Requests" heads the Requester's list. The page now also shows Activity under the Journey (the preview's tab).
  The preview opens the side panel in the popup until #636 makes it the third pane, and has no stepper yet.

## December 15: Bug reports close with their fix and are deleted (#640 of spec #631)

Branch `ticket/640-close-and-delete`, from `feat/631-requests-redesign-bug-reports` (with #638 in). No PR: one
integration PR follows the tickets. Nothing was filed, closed or deleted in `lane-bug-reports`, and no storage object
was touched. Scope as Nikhil set it on 2026-12-14.

- **Deletion:** `scripts/bug-reports/delete-reports.mts` (logic in `deletion.mts`, `gh` and Storage ends in
  `clients.mts`). Per environment: reports closed more than 90 days ago with their `bug-reports/<id>/` folders, and
  folders no report names whose newest file is over a day old. Dry run by default; `--delete` lists, then asks for the
  environment's name; `--email` takes one person's reports for account deletion; `--as-of` (Lane Staging only) forces
  the date for the staging test. Nikhil's `gh` login and a local env file; no Supabase key in GitHub. The flag is
  `--env`, because Node itself takes `--env-file`.
- **Fallback auto-close:** `.github/workflows/close-bug-reports.yml` and `scripts/bug-reports/close-linked-reports.mts`,
  on trial behind the note in `docs/agents/triage-labels.md`: it stays only if the keyword test fails. It closes a
  linked report only when Nikhil wrote the Lane issue's links and Nikhil, or a PR merged into `main`, closed it. Its
  secret `LANE_BUG_REPORTS_CLOSE_TOKEN` (token "Lane: close fixed Bug reports", `lane-bug-reports` only, Issues: read
  and write) isn't created.
- **Docs:** "How a report becomes Lane work" and the keyword-or-workflow rule in `triage-labels.md`; "Closing a report
  with its fix" and "Deleting reports" in `docs/operations/bug-reports.md`; `delete-a-person.md` 3.6 (Close is now
  3.7), `delete-a-workspace.md`, `retention-and-privacy.md` and `where-data-lives.md`.
- **Checks:** `deletion.test.ts` (the 90-day and one-day edges, environments, dry run, a failed folder keeping its
  issue, email mode against the real `bugReportBody`), `clients.test.ts`, `close-linked-reports.test.ts`.
- **Left for Nikhil** (`bug-reports.md` has the steps and the tables): the keyword test on Lane Staging; if it fails,
  the token, the secret and the workflow test once it is on `main`, otherwise delete the workflow; the staging real
  run with `--as-of`. A monthly run deletes reports 90 to about 120 days after closing, later than the policy's
  "within 90 days": run it every two weeks, or lower `CLOSED_DAYS`.

## December 15: #634, Lane's sizes and spacing from the token library (spec #631)

Built on `ticket/634-sizes`, off `feat/631-requests-redesign-bug-reports` (with #632, #633, #637 and #638 merged in), as
decided in #618. No PR: the integration PR is written after the spec's tickets merge.

- **Theme.** Compact sizes: controls 24 / 28 / 32px, button padding 8 / 10 / 12px, textarea padding 6px 12px, sidebar
  rows 28px, page strip 44px, table head 36px, menu rows 30px, menu padding 6px, menu item padding 0 18px 0 14px,
  toolbar icons 28px, checkbox 14px. Touch sizes sit in the one device rule: controls 28 / 32 / 36px, sidebar rows
  36px, `--lane-toolbar-icon-size` 32px. Tight spacing: `--space-1` 4px (unchanged), then 6, 10, 14, 18, 20, 24, 32,
  40 and 56px. The theme's comment says the number is a position, not a size. The sidebar stays 256px.
- **Retired:** `--space-20` and `--space-24`. Their two uses (the metric chart's height, the metric popup's scroll
  padding) read `--space-16`. The bridge and Arc's foundation no longer declare them: the foundation removal is a
  logged adaptation with a new local hash (`adaptations-components.md`, `log-build-8-and-better-auth.md`).
  `design:check` fails if either is declared or read anywhere in `src/` (`auditRetiredNames`).
- **Provenance doc.** A fifth part, `token-provenance/sizes-and-spacing.md`: every size, touch size, unchanged size and
  spacing step with its library record, and the spacing scale's derivation (reproduced from the library's
  `audit/literals.csv`: 839 spacing rows, 1,468 uses). `lane-theme.test.mjs` compares the theme with its tables, on a
  desktop and in the device rule. `theme-file.md` and `lane-tokens.md` follow.
- **Snapshots re-recorded** (production build, local database), all because sizes changed: `row-identity-system`'s
  twelve baselines (request, comment and notification rows; light and dark; desktop and mobile), `selection-controls`'
  eight radio-group baselines, `frame-sidebar-menus`' `new-project-keyboard-focus` (32px to 28px), and
  `theme-parity/baseline.json` (size and spacing names only). `row-identity-system`'s notification dot lane is
  `--space-4`, so its width check reads 14px.
- **Checked in the browser** (signed in, local database, production build, Report a bug on; screenshots in
  `lane-build-notes/634/walk`): Requests, a row's context menu, a Request, the New Request form and Settings → Profile,
  light and dark, at 1440, 1024, 768 and 390. No page scrolls sideways and no control's contents spill out of it. The
  sidebar is 256px; the Report a bug row is 28px with its Beta badge inside. A coarse pointer at 1024 resolves the
  touch sizes. The CI set and the size-sensitive specs (phone panel, narrow list, Inbox, title filter, pane finish,
  rows, ⌘K, preview, Impact, Metrics; 31 tests) pass on the build, and `report-a-bug`'s "on" half passes.
- **For Nikhil.** Several components keep their own 44px touch targets on a coarse pointer (the approved "phone/coarse
  targets are 44px" rule of 2026-10-13): Arc's sidebar block rows and header actions, the filter toolbar's icon
  triggers, context-menu items, the Inbox toggle and the lifecycle buttons. There, 44px wins over the touch sizes
  (sidebar rows render 44px, not 36px). Buttons, fields and selects take 28 / 32 / 36px. Whether those targets drop to
  the library's touch sizes is a decision, not a theme value. Settings' tab strip scrolls sideways at 390 by design.

## December 15: the beta bar and "beta" in product copy (#639 of spec #631)

Branch `ticket/639-beta-bar`, from `feat/631-requests-redesign-bug-reports`. No PR: one integration PR follows the
tickets.

- **Built:** Arc's free `announcement-bar`, installed through the shadcn CLI (`@uiarc/announcement-bar`, the Arc MCP's
  command) and adapted to the theme's names and motion presets; hashes and the adaptation are in
  `arc-source-hashes.json` and the new ledger part `arc-sources/log-beta-bar.md`. The CLI also overwrote
  `motion-tokens.ts` and `lib/motion-tokens.ts`; both were restored to Lane's.
- **The bar** (`src/components/shell/beta-bar.tsx`): one message, neutral, dismissible, remembered under
  `arc-announcement:lane-beta`, region "Beta". With Bug reports on: "Lane is in beta and free while it is. Found
  something broken?" and "Report a bug", which opens #637's popup (focus returns to it). With them off: "Lane is in
  beta and free while it is." and no action. `sidebar-view.tsx` mounts it first in `<main>`, above the content scroll
  area, and in the Settings branch's `main`, now a 100dvh column so the Settings frame gives up the bar's height.
- **Copy:** `BILLING_PILOT_LINE`, `NOTHING_TO_PAY` and the sign-up hint say "beta"; their tests changed for the
  strings only. The constant names and code comments keep "pilot"; the Terms page is unchanged.
- **Checks:** `beta-bar.test.ts` (four pages, beside the sidebar, both switch states); `e2e/beta-bar.spec.ts` (off: the
  note alone on Requests, a Request, the Inbox and Settings, and dismissal surviving a reload; on: the action opens the
  popup, focus returns by mouse and keyboard, the sidebar row stays after dismissal). Its off half joins the CI set.
  Screenshots, light and dark at 1440 and 390, both switch states, in `lane-build-notes/639/shots/`.

## December 15: Screenshots in Bug reports (#638 of spec #631)

Branch `ticket/638-screenshots`, from `feat/631-requests-redesign-bug-reports` (after #637 merged into it). No PR: one
integration PR follows the tickets. Bug reports stay **off** until #641.

- **Built:** Arc's `file-upload` (free; shadcn CLI as transport, read through Arc's MCP first), used without
  `onUpload`, so it only lists and checks. Two logged adaptations with hashes: `motion.*` to `m.*`, icon roles and
  motion delays from tokens (tsx), and theme tokens for every length (css). The popup owns the list and writes the
  approved refusals ("Only PNG, JPG or WebP images.", "Larger than 10 MB.", "Only 3 images per report."), with a live
  line that reads each reason out. Paste into the note, and a drop anywhere in the popup, add images (Lane's addition,
  logged in `arc-sources/log-bug-report-screenshots.md`). The note is still required; images alone can't be sent, and
  the discard question still guards the text only.
- **On Send:** Prepare also checks the images' names, types and sizes and signs one upload per image at
  `request-attachments/bug-reports/<report-id>/screenshot-<n>.<png|jpg|webp>` (`signUpload`). The browser puts each
  there (`uploadToSignedUrl`); any failure is the generic Alert with the text and images kept. File takes the names
  Prepare gave (checked against that exact pattern), lists only those `storedObject` finds, each as a Supabase
  dashboard link (project from `NEXT_PUBLIC_SUPABASE_URL`; the path alone when it names none) with the plain path under
  it. That one deviation from the spec's File signature (`screenshots: string[]`) is because the bucket helpers can't
  list a folder.
- **Local stand-in:** `src/lib/bug-report-storage.ts` picks a storage stand-in on the local Playwright app. It signs
  addresses in Supabase's form on the configured project (allowed by the CSP), which the spec answers with
  `page.route`, so nothing reaches Lane Staging's storage.
- **Data map:** `where-data-lives.md` 1.3 and the GitHub row name the `bug-reports/` prefix; `empty-bucket` counts
  Bug report screenshots apart (they go with everything else, as before), with a test in `scripts/cutover/empty.test.ts`.
  `docs/operations/bug-reports.md` has a Screenshots section.
- **Checks:** `bug-report-screenshots.test.ts` (new: validation, signing under the report's folder, only arrived files
  listed, links and paths), `bug-report-actions.test.ts`, `empty.test.ts`; `e2e/report-a-bug.spec.ts` passed both
  halves locally (new: paste, file button, drop, GIF / 12 MB / fourth refused, a failed upload keeps everything, Try
  again uploads three images under one folder). Walk screenshots (1440 light and dark, 390) in
  `lane-build-notes/638/walk/`.
- **Left for Nikhil:** on Lane Staging, once the token is in, send a report with a screenshot and check the dashboard
  link opens its preview (the link's form is Studio's, not documented; the path is the fallback).

## December 15: #633, Lane's colours from the token library (spec #631)

Built on `ticket/633-colours`, off `feat/631-requests-redesign-bug-reports` (with #632 and #637 merged in), as
decided in #617. No PR: the integration PR is written after the spec's tickets merge.

- **Theme.** Every colour in `src/styles/theme.css`, light and dark, is #617's table word for word: the library's
  Display P3 value written in `oklch`. The theme holds no hex, `rgb()` or LCH (shadows' black is now `oklch`). The
  tweakcn half came through `pnpm theme:paste` from `references/lane/theme-export.css`; tweakcn's `--accent`,
  `--accent-foreground` and `--border`, which never paint, take the neutral ramp's nearest record. Brand assets were
  regenerated.
- **Provenance doc.** `docs/design-system/token-provenance.md` is an index (the library's place, the rules, contrast)
  with #617's table in four parts under `token-provenance/` (the token budget split it). It is the only place the
  library is named. `lane-tokens.md` points to it and marks 2026-11-02 replaced; `DESIGN.md`'s visual system and
  `theme-file.md` follow. #634 adds sizes and spacing to the same index.
- **Checks.** `lane-theme.test.mjs` compares the theme with the doc's tables, reads every library value back from its
  Display P3 record, and rejects hex, `rgb()` and LCH; the November 2 frozen-role tests are retired. Contrast is now
  measured unclipped (as a P3 screen shows it) and covers links, status words and tones on the card. `design:check`
  warns on dark-mode destructive only: 4.06:1 on the card, 4.01:1 on its fill (#617 measured 4.08 and 4.00 from the
  unrounded values).
- **Snapshots re-recorded** (production build, local database): `selection-controls`' eight radio-group baselines,
  `frame-sidebar-menus`' `new-project-keyboard-focus`, and `theme-parity/baseline.json`. `row-identity-system` passes
  unchanged.
- **Checked in the browser** (signed in, local database, production build; screenshots in `lane-build-notes/633/walk`):
  Requests, a Request, New Request, Settings → Profile and Members, the phone sidebar and sign-in, light and dark, at
  1440, 1024, 768 and 390, with no sideways scroll.
- **For Nikhil.** Next's CSS compiler still adds its own sRGB fallbacks to the built CSS; the theme file has none. The
  Report a bug row was off (`LANE_BUG_REPORTS`) during the walk.

## December 15: Report a bug, text only (#637 of spec #631)

Branch `ticket/637-report-a-bug`, from `feat/631-requests-redesign-bug-reports`. No PR: one integration PR follows the
tickets. Bug reports stay **off** (`LANE_BUG_REPORTS` unset) until #641.

- **Built:** `bugReports()` (on only with `LANE_BUG_REPORTS=1` and `LANE_GITHUB_ISSUES_TOKEN`), and `env.ts` warns
  when the switch is on without the token. The `workspace-sidebar` block has a foot (`footAction`, a logged adaptation
  with new hashes) holding "Report a bug" with an Arc Badge "Beta" for every role, only while the switch is on. The
  popup (`src/components/bug-report/`) is the adaptive dialog with `guardTypedText`, loaded through `popupCode`, using
  the strings approved on PR #642 (counter from 4,000; the note is required). Two Server Actions
  (`src/app/(app)/bug-report-actions.ts`): Prepare checks the switch, the note and the flood limit and makes the
  10-character report ID; File checks again, counts the report and files the issue (`src/lib/github-issues.ts`,
  labels `bug-report`, plus `staging` when `VERCEL_PROJECT_NAME` is `lane-staging`).
- **The flood limit** is checked in Prepare (`getRemaining`, so nothing uploads past it) and counted in File
  (`limit`), so a File call that skips Prepare still counts. It fails open with one log line per report.
- **Local stand-in:** `localE2eApp()` (split out of `aiReviewStandIn`) picks the GitHub stand-in on the app Playwright
  starts on a local database. A note containing "make the stand-in fail" fails it.
- **Done for Nikhil (his approval, 2026-12-14):** the private repo `Nikhilsharma-lab/lane-bug-reports` and its labels
  `bug-report` and `staging` exist. Nothing was filed into it.
- **Left for Nikhil:** run `scripts/bug-reports/add-github-token.sh` (prints the pre-filled token link, adds the token
  to Lane and Lane Staging), then write the rotation dates in `docs/operations/bug-reports.md`. The privacy policy's
  new effective date is 15 December 2026; if it reaches production later, move the date to that day (the legal pages'
  test names it).
- **Checks:** `bug-report-actions.test.ts` (29 cases), `env.test.ts`, the legal pages' test; `e2e/report-a-bug.spec.ts`
  passed both halves locally (on: four roles, send, fail, discard guard, Cancel, empty note, phone; off: no row), and
  the off half joins the CI set. Screenshots in `lane-build-notes/637/shots/`.
- **Not in this ticket:** screenshots and the `bug-reports/` storage prefix (#638), the Announcement bar (#639),
  deletion and auto-close (#640). The rail tooltip is in the block's code, but Lane's managed sidebar has no rail, so
  only the column and the phone peek panel show the row.

## December 15: #632, Arc's foundation refreshed, the nine names and the one device rule (spec #631)

Built on `ticket/632-foundation`, off `feat/631-requests-redesign-bug-reports`, as decided in #600. No PR: the
integration PR is written after the spec's tickets merge.

- **Foundation.** `src/components/arc/foundation.css` is upstream's file of today (upstream SHA-256 `2adb68a9…`, in
  `arc-source-hashes.json`) with Lane's two painting blocks appended: the geometry roles with `--icon-size-*`, and the
  `svg.lucide` / `data-icon-size` sizing rules. The light `--text-muted` at `--neutral-8`, the 12px `--radius-control`
  and the `none` shadows are retired. The foundation sits in its lower layer, so none of upstream's new values paint.
- **The nine names.** `--lane-tone-teal`, `-sky`, `-orchid`, `-violet`, `-rose`, `-amber` and `-green` carry #617's
  light and dark values; `--lane-text-field` is 14px and `--lane-text-field-floor` 0. The bridge renames all nine to
  Arc's names, and `design:check`'s Arc coverage now reaches them because the refreshed foundation declares them.
- **The one device rule.** `theme.css` has exactly one `@media`, `(max-width: 640px), (pointer: coarse)`, in Lane
  additions. It sets both field names to 16px. `design:check` fails on any other `@media` in the theme file, on a
  duplicate, and on the rule placed in the tweakcn half (`token-contract-theme.test.mjs`). `theme-file.md` says so.
  #634 adds its touch sizes to the same rule.
- **Every field.** Arc's Input, Textarea, PasswordField, SearchField, the comment composer and Settings Command read
  `--text-field`; the 16px rules in `auth.module.css`, `profile-account.module.css` and `workspace-rows.module.css`
  are deleted. Logged in `arc-sources/log-build-8-and-better-auth.md`.
- **Checked in the browser** (local database, a throwaway walk, results in `lane-build-notes/632/`): sign-in, sign-up
  and forgot password, Profile's name, the workspace name, the list's title filter, workspace search, New Request,
  the comment box, Settings → Metrics' Add metric and Settings Command. At 390 and at 1024 with touch every field is
  16px or more; at 1440 with a mouse every one is the size it was before the change (base and head walked side by
  side). The screenshot specs (`frame-sidebar-menus`, `row-identity-system`, `selection-controls`) and `theme-parity`
  pass unchanged; no snapshot was re-recorded.
- **For Nikhil.** Three fields were already larger than 14px at 1440 and are left as they were: New Request's title
  (18px) and Description (16px), and Settings → Metrics' Add metric fields (16px, from #318's
  `metric-definition-form.module.css`). The other page-level phone rules (`intake-form`, `metric-definition-form`,
  `request-picker-layout`) still restate 16px and are now redundant; they were outside this ticket. A real iPhone and
  a touch iPad remain the not-automated check.

## December 13: release #582 passed staging on `b7f20669`; production waits for Nikhil

Release [#582](https://github.com/Nikhilsharma-lab/Lane/issues/582) now ships all of `main` at `b7f20669`. Nikhil
held it for the coaching notice (#603), which brought #587, #588 and #602 along. Staging passed at 2026-12-13T02:57:42Z;
the log is [#582's staging comment](https://github.com/Nikhilsharma-lab/Lane/issues/582#issuecomment-7664826784).
Production is untouched (`877a8c17`, 0060).

- **Built since the December 12 entry:**
  - **#603:** for a solution or hybrid, the review shows a notice under "Review Request": "This is a solution, not a
    problem" (warning) or "Next time, start with the problem" (info). Edit Request's re-check ends "then save your
    changes." §4.2 of `journey-create-to-pickup.md` was updated.
  - **#605:** the staging walk on `efbfe1c3` found the unclear refusal (#588) rendered at the foot of the composer,
    below the fold, while focus went to the Description. It now renders under the Description, and
    `e2e/intake-unclear.spec.ts` checks it is in view.
- **Claude ran staging, at Nikhil's request.** `2-deploy.sh` and `3-staging-checks.sh` ran with their answers fed in
  one at a time. Playwright walked the 13 checks against the deployed site as an Admin, a Member, a Guest and a
  Viewer, with the real AI gate (17 reviews over three walks). Screenshots are in
  `lane-build-notes/release-main-2026-12-11/run-2026-12-12/`. The wizard gained checks for the coaching notice,
  unclear text, Settings → Metrics and #602's pickup wording.
- **Kept on staging:** the follow-up checks need a released Request, which `protect_release_history` won't let
  anyone delete, so "Walk 582 kept (release history)" stays (org `EkQeOzkyElR7Mu2OpFgeWzuavzICWxx3`, 7 Requests; ids
  in `walk-efbfe1c3/kept-workspace.md`). Its people were signed in again with `testSessionCookies` after a database
  check that each id belongs to that org, because `signInTestUser` only signs in people made in the same run (#399).
- **Production, in this order:**
  1. Nikhil posts a new go-ahead naming `b7f20669`. His earlier comment named `38dbe971`.
  2. He runs `1-migrate-0061.sh production` himself. It reads the database URL from his clipboard and the export
     passphrase from gpg, and ends with a pickup check in his own workspace. The expected deployment is
     `dpl_4FnuiF9yvJnXfQdd5MDXvM4hHWRE`.
  3. Claude runs `2-deploy.sh production`, which deploys only `b7f20669`.
  4. Nikhil walks `4-production-check.sh` in his own workspace. No test people are made on production.
- **Nikhil may migrate other things to staging first.** That doesn't undo #582's staging pass. Production still gets
  only `b7f20669`, and anything newer needs its own release. Until production is done, it keeps the bugs #586 fixes
  (about half of solution-shaped Requests show "Review unavailable"). If the wait runs to days, one option, not
  chosen, is to deploy `b7f20669` first and apply 0061 later; that would change the wizard's gates.
- **Staging's rollback** reaches only `dpl_87usRb8nE2yxXB4x53ixvCiBhAH2` (`efbfe1c3`), because Hobby reaches one
  deployment back.

## December 12: plain-language pass on Settings → Metrics, the measurement plan and the AI gate (#592)

A task ticket on the wayfinder map [#590](https://github.com/Nikhilsharma-lab/Lane/issues/590). Branch
`fix/592-plain-language`. Nikhil approved every rewrite, and the offline line in all 15 places it shows.

- About 60 strings changed; the full list is on [#592](https://github.com/Nikhilsharma-lab/Lane/issues/592). The AI
  gate says "Lane’s AI" instead of "review" or "framing check", and its Unclear refusal is "Lane couldn’t tell what
  this is about" (`journey-create-to-pickup.md` §4.2 updated). Settings → Metrics says "can’t be picked for new
  goals", calls the counting line "How it’s counted" and the link "Source". The measurement plan says "Main metric"
  (as Settings does), and the four older "after launch" lines say "after release".
- After #603 added the coaching notice, the first-run hint for a solution or hybrid is just "Lane’s AI read this
  as a fix." The notice already says to check the rewrite, and Nikhil chose the short line (2026-12-14).
- One new string: a guardrail hint, shown beside Add guardrail and then under the first guardrail.
- The shared offline line is now "You’re offline. Try again once you’re back online" everywhere.
- Not changed: the "Review Request" button, and the first-run guide's "Lane checks the framing" (outside the three
  areas).
- Local runs: the nine affected browser spec files pass (one offline test needs a production build and was
  skipped); `perf-composer.spec.ts` (perf config) wasn't run. Screenshots in `~/Documents/Work/lane-build-notes/592/`.

## December 12: Pick up's blocked reason is an Alert under the title, in plain words (#591)

A task ticket on the wayfinder map [#590](https://github.com/Nikhilsharma-lab/Lane/issues/590). Branch
`fix/591-pickup-blocked-reason`. Nikhil approved the layout and every reason's before/after
([#591 comment](https://github.com/Nikhilsharma-lab/Lane/issues/591#issuecomment-7648219896)).

- The greyed Pick up stays in the 44px strip at every width (phones included) and is described by the reason. The
  reason shows as the installed Arc Alert ("Can’t pick up yet") under the title, on the Request page and in the
  preview. A Guest submission waiting to be taken on has no Alert: its notice already says so to every reader.
- Every reason ends in "before pickup"; someone who can't fix it is told who can ("Ada Admin needs to add a PRD or
  brief before pickup."), the PRD reason included. The two "No existing data" lines changed in the New Request form
  too, so the plain-language pass (#592) treats them as done.
- Local runs: the four affected specs pass; screenshots (390/768/1440, light and dark, Admin and Member) in
  `~/Documents/Work/lane-build-notes/591/shots/`.

## December 12: three staging bugs fixed for release #582; the unclear gate outcome and the Metrics redesign in review

Release [#582](https://github.com/Nikhilsharma-lab/Lane/issues/582)'s first staging walk (on `f9295451`, 2026-12-11)
found five things. Nikhil's call (2026-12-12): fold the three bugs into #582, and hold items 4 and 5 for the next
release. #583 (#579) merged first, so all five PRs ran e2e in CI.

- **Merged on `main` (`38dbe971`):**
  - **#586:** Haiku sometimes answered `solution` with no problem to solve, and the gate showed "Review unavailable right now". The handoff blamed the extra suggested change, but that was only part of it. The model's schema now requires the problem for every classification (discarded for a problem), and a solution's suggested change is dropped. 8 of 8 live reviews passed after the fix. `docs/deferred/resolved.md` now says the rate limiter fails closed.
  - **#584:** finalizing a PRD upload revalidates `/` and the Request's page, so "Needs a PRD or brief" clears after creating with a PRD file.
  - **#585:** "Remove PRD or brief" on the PRD row in New Request and on the Request page (Requester or Admin, Open), and the button reads "Change PRD or brief" once one is set.
- **Release #582 on staging:** still paused. In `release-main-2026-12-11/`, `release-record.env` lost only `BUILD_COMMIT` and the old Goal-card result. The promoted values stay, so `2-deploy.sh staging` takes its redeploy path; clearing them would make it refuse, as staging no longer serves `877a8c17`. `3-staging-checks.sh` has a new stage for the three fixes. Nikhil runs `2-deploy.sh staging` with `38dbe971`, then the checks. The wizard may flag `LANE_E2E_LOCAL_DATABASE` (#583): it is local-only and must never be set on Vercel. Plan comment:
  [#582](https://github.com/Nikhilsharma-lab/Lane/issues/582#issuecomment-7643208138).
- **In review, for the next release:**
  - [PR #588](https://github.com/Nikhilsharma-lab/Lane/pull/588): a fourth gate outcome, **unclear**. Unreadable text is refused with Nikhil's copy, "This isn’t human readable", and never saved or stored as a classification. Live, all 5 gibberish samples came back unclear and no real Request did. §4.2 of `journey-create-to-pickup.md` was updated.
  - [PR #587](https://github.com/Nikhilsharma-lab/Lane/pull/587): Settings → Metrics is **Standard metrics** then **Custom metrics**. Only Admins create their own metrics (the server rebuilds a Member's Standard metric from its answers), and the personal Standard switches are gone; their table stays unread (`DEFERRED.md`, STANDARD METRIC SWITCHES TABLE). This reverses parts of #523 and the "Members create" rule; `AGENTS.md`, `GLOSSARY.md` and `scope-and-authority.md` were updated.
- Notes and live scripts: `~/Documents/Work/lane-build-notes/` (`bug-ai-gate/`, `bug-prd-badge/`, `bug-prd-remove/`,
  `ai-gate-unclear/`, `metrics-library/`).

## December 11: the AI gate runs locally without real keys, and CI runs a Playwright set (#579)

Issue [#579](https://github.com/Nikhilsharma-lab/Lane/issues/579), both parts (Nikhil's call, 2026-12-11). Branch
`e2e/579-local-ai-gate-and-ci`. Notes and logs: `~/Documents/Work/lane-build-notes/579/`.

- **Stand-in:** `src/lib/ai-review-stand-in.ts`. With `LANE_E2E_LOCAL_DATABASE=1`, a local `lane_test_*` database, a
  local `http://` sign-in address, no KV and no Vercel names, `checkAiRateLimit` counts the same five reviews a minute
  in memory and `triageRequest` asks a local model that always answers Problem, through the gate's own parsing and
  signing. No new AI call, route or table. Production and Lane Staging fail every one of those conditions, and
  production still refuses to start without KV (`src/lib/env.test.ts`).
- **The files test** in `e2e/instant-create.spec.ts` runs with the real keys or the stand-in.
- **CI:** `.github/workflows/test.yml` job `e2e` runs `scripts/e2e/ci-specs.sh` (instant-create, the #552 composer
  spec, the two Requests-list follow-up specs, request-journey-current) on a production build against the job's
  Postgres, with made-up values only. No secrets or repo settings needed. Screenshot specs stay out (`-darwin`
  baselines). `docs/agents/local-browser-checks.md` §7.

## December 11 — Escape went to the layer under a popup that had just opened (#551 spec flake, #573, #578)

`e2e/standard-metric-switches.spec.ts` (#551) flaked at "switching CSAT back on…": the metric popup stayed open after
Escape. A real bug: Radix's dismissable layer listened for Escape only while it last rendered as the top layer, so for
~50 ms after a popup or picker opened over the New Request composer, Escape closed the composer (and left the metric
popup orphaned over the page). Both are merged on `main`; production (`877a8c17`, #523's release) doesn't have them.

- **#573** handed Escape on between Lane popups. **#578** replaced it with `patches/@radix-ui__react-dismissable-layer@1.1.19.patch`
  (Nikhil's call): every layer listens from the start and acts only if it is on top when the key arrives, so popups,
  pickers, menus and selects all get it. `e2e/popup-escape-over-popup.spec.ts` presses Escape the moment a layer joins
  Radix's set: red every run without the patch. `DEFERRED.md`'s **RADIX LAYER UPGRADE** says what to do when the
  package moves; 1.2.4 still has the gap.
- **#578 also:** `scripts/design-system/colour.mjs` reads `lab()`/`lch()`, which a production build paints `oklch()` as,
  so specs with contrast checks run under `LANE_E2E_START=1`.
- **Local Redis:** the main checkout's `.env.local` used production's Upstash (the store `lane-local-ratelimit`, connected
  to production on 2026-12-04), so local runs wrote rate-limit counts into it. It now uses its own database
  (`peaceful-panther-186917`), set by `~/Documents/Work/lane-build-notes/551-flaky/local-redis.sh`.
  `docs/agents/local-browser-checks.md` §2 says local KV is staging's or your own.
- **Owed:** the next production release from `main` carries #573 and #578. Keep `hotfix/552-production` and the tag
  `552-rollback-production` while #523's release can still roll back to the hotfix. Diagnosis notes:
  `~/Documents/Work/lane-build-notes/551-flaky/`.

## December 11: two e2e failures fixed, one of them a production bug (#574, #575)

- **#574 ([PR #576](https://github.com/Nikhilsharma-lab/Lane/pull/576)):** `selection-controls.spec.ts`'s four
  chosen-radio baselines were stale after #544 gave chosen radios the accent. Re-recorded at Nikhil's call. Fonts were
  not the cause. `docs/design-system/theme-file.md` now says to re-run screenshot specs after a token change.
- **#575 ([PR #577](https://github.com/Nikhilsharma-lab/Lane/pull/577)):** in New Request, a Goal card missed the click
  when the Description had focus. The plain Textarea dropped its size while focused, so blurring it pushed the cards
  44 px down mid-click. **This has been in production since #523's release (2026-12-10).** Nikhil's call: no hotfix,
  as a second click is expected to work; it ships with the next release from `main`, which also carries #562.
  `instant-create.spec.ts`'s "with files" test now skips without `ANTHROPIC_API_KEY`, `KV_REST_API_URL` and
  `KV_REST_API_TOKEN`. The main checkout's `.env.local` gained the KV pair on 2026-12-11; worktrees' made-up files
  still lack it. With real keys it passed on `main` `f9295451` against a local database
  ([comment](https://github.com/Nikhilsharma-lab/Lane/issues/575#issuecomment-7611285751)).
- **Next release's staging walk must include:** New Request with a file attached, Review Request with the real AI gate,
  then Create. Check that the Metric and Pass/fail cards take the first click after typing a Description, and that the
  upload step stays visible.
- **In progress:** [#579](https://github.com/Nikhilsharma-lab/Lane/issues/579), Nikhil's call 2026-12-11: both parts,
  the AI gate locally without real keys and a small Playwright job in CI. CI runs none today, which is how #574 and
  #575 reached `main`. Logs: `~/Documents/Work/lane-build-notes/574-575/`.

## December 10: the four cutover files leave the token budget's baseline (#540)

Issue [#540](https://github.com/Nikhilsharma-lab/Lane/issues/540). The baseline lists only `intake-form.tsx` and
`intake-uploads.ts`.

- **`src/lib/auth-server.ts`:** split by a pure move into `src/lib/auth-server-*.ts` (paths, roles, emails, code
  limit, checks). `handleAuthRequest` and `askAuthServer` stay at `@/lib/auth-server`. Lint fences the parts as it
  fences the module (`oxlint.config.mts`; `src/test/auth-fences.test.ts`).
- **`scripts/cutover/test-kit.ts`:** split into `test-kit-run.ts`, `test-kit-exports.ts` and `test-kit-catalog.ts`;
  the scratch databases stay.
- **`scripts/cutover/kit.test.ts`:** its refusal table moved to `kit-refusals.ts`, a fixture, so it still clones one
  scratch database (#428).
- **`docs/operations/better-auth-cutover.md`:** exempt for good in `scripts/token-budget.mjs`. Unchanged: its section
  numbers and links still hold for #544's and #550's wizards.

## December 10: follow-ups on the Requests list, built on the integration branch (#562)

Spec [#562](https://github.com/Nikhilsharma-lab/Lane/issues/562) (map #553) is built on `feat/562-follow-ups-on-list`,
in [PR #568](https://github.com/Nikhilsharma-lab/Lane/pull/568), not merged. Tickets:
[#563](https://github.com/Nikhilsharma-lab/Lane/issues/563) (the visible Create follow-up Request button on Measuring
and the "Follow-up of LAN-n · ‹title›" line in its popup),
[#564](https://github.com/Nikhilsharma-lab/Lane/issues/564) (follow-ups nested under their Original Request, with one
row key per copy) and [#565](https://github.com/Nikhilsharma-lab/Lane/issues/565) (Create follow-up Request from a
row's right-click menu, staying on the list). Behaviour and the build's calls are in
`docs/requirements/lifecycle.md` §5 ("Follow-ups on the Requests list"); the design calls are in `DESIGN.md`
(Verification, Approvals). Notes and logs: `~/Documents/Work/lane-build-notes/562-follow-ups/`.

- **Calls in the build:** a group counts its own Requests (a follow-up nested in its own group included, never a copy
  nested from another group), and nested copies never use up the first 25. Clicking the other copy of the previewed
  Request keeps the preview; closing it returns focus to the copy it was opened from. An ungrouped list is a treegrid
  only while it shows nesting. Folded originals travel in the address as `folded-follow-ups`. A row the list focuses
  after a pointer create or Show it gets the keyboard ring. Arc `context-menu.tsx` lets a row keep its own
  `aria-expanded` (Arc log, Build 8 part).
- **Nikhil's calls on review (2026-12-10):** Show it keeps its fallback (the follow-up's own row when the widened
  filters hide the original). "Go to LAN-n" joins the row menu of a follow-up showing the "Follow-up of LAN-n" pill,
  the keyboard's way to the pill's jump.
- **Tests:** `pnpm test` passed (4839 tests). Playwright on a local database passed: request-list-follow-ups,
  request-list-create-follow-up, request-journey-current, request-journey-popups-journey-actions, request-outcome,
  workspace-roles-guest-and-viewer, request-preview-beside-list, list-remembers-place (14 tests).
  `request-list-create-follow-up.spec.ts` runs only on a local database: its cleanup deletes released Requests past
  their guard.
- **Known failures, not from this build:** they fail the same on the integration tip without the review fixes (logs in
  `suites/review-fixes/preexisting-base/` and `preexisting-branch/`):
  - `e2e/list-title-filter-and-search.spec.ts:199`, one of #545's twelve (`expect(received).toBeGreaterThan(expected)`,
    the search result's load-ahead);
  - `e2e/selection-controls.spec.ts:36`, not in #545: its radio-group screenshot differs by 984 pixels (font
    fallback on this machine);
  - `e2e/instant-create.spec.ts:131`, not in #545: "with files" times out waiting for the composer's Metric combobox.
- **Still owed:** the screen-reader walk over a nested chain, the row menu's Go to LAN-n and the Create follow-up
  popup, signed in as all four roles (`docs/agents/local-browser-checks.md`).

## December 10: #523 released to staging and production (#544)

Spec [#523](https://github.com/Nikhilsharma-lab/Lane/issues/523) (Goal cards, the metric popup, Standard metrics and
the PRD rule) serves Lane Staging and production, on build `877a8c17`. Ticket
[#544](https://github.com/Nikhilsharma-lab/Lane/issues/544); the wizards and `release-record.env` are in
`~/Documents/Work/lane-build-notes/release-523/`.

- **Both environments are at 0060**, applied by the kit pinned at #547 (`059991a2`). 0060 archived the starter
  metrics no Request used and nobody renamed: 286 in 47 workspaces on staging, 6 in 1 workspace on production, each
  with an "Archived by Lane" history entry. Their rollback is the export taken before 0057.
- **Why `877a8c17`:** staging first served `620beaa7`, where the Standard metric switches failed (the composer kept
  the old library until a refresh, and an on switch was white on white in dark mode). #551 fixed them as `86725f81`.
  The attachments e2e then hit #552. Once #559 merged, Nikhil chose to release #523 with the fix, so every check was
  walked again on `877a8c17`. Since `86725f81` the only app change is #559; #560, #561 and #566 are tests, tooling and
  docs.
- **Side effect of #551:** every chosen checkbox, radio and radio card is now Lane's accent blue, not foreground.
- **Staging:** promoted at 2026-12-10T07:32:23Z, passed at 07:47:47Z
  ([log](https://github.com/Nikhilsharma-lab/Lane/issues/544#issuecomment-7579102099)).
- **Production:** at 06:27Z, before the release, the #552 hotfix (`e85b1c78`, increment 7's `c6cac29c` plus the fix)
  replaced increment 7's build. The pilot teams were told at 08:11Z, 0057–0060 were applied 08:25–08:34Z, and
  `dpl_4FnuiF9yvJnXfQdd5MDXvM4hHWRE` was promoted at 08:42:25Z. The walk and `check-blanks` passed at 08:44Z
  ([log](https://github.com/Nikhilsharma-lab/Lane/issues/544#issuecomment-7580381645)). The rollback is
  `vercel rollback dpl_6CiqCfYhifX9jicdNkWEPGp5d3ev` (the hotfix), which runs on 0060.
- **#552 is fixed in production:** #559, #560 and #561 are merged, and `877a8c17` holds them. The release order in
  the entry below no longer applies.
- **Still owed:**
  - #544 part 4: `DEFERRED.md`'s "#523 DEPLOYED TO PRODUCTION" trigger has fired. A small PR drops the two-argument
    `request_measurement_ready(jsonb, text)`;
  - the three release exports, added to #550: staging's by 2027-01-06, production's two by 2027-01-07. The 08:15
    production export was never used and can go any time;
  - #545, the twelve e2e specs failing since before increment 7.

## December 10 — New Request's "Maximum update depth" crash, and its retro (#552)

Bug [#552](https://github.com/Nikhilsharma-lab/Lane/issues/552) is fixed in three stacked PRs, none merged:
[#559](https://github.com/Nikhilsharma-lab/Lane/pull/559) (the fix) ← [#560](https://github.com/Nikhilsharma-lab/Lane/pull/560)
(the retro) ← [#561](https://github.com/Nikhilsharma-lab/Lane/pull/561) (the e2e tripwire). Merge in that order.

- **Cause:** the composer made its form's host div inside a state updater. Clicked while that host's transition was
  pending, React replayed the updater on every render, made a new host each time and remounted the form into it. The
  Arc Button `setRefs` frame was only where React's counter ran out. Staging reached it by being slow, not by its
  data: every spec makes fresh workspaces.
- **Fix (#559):** one host per provider, made outside any updater. `e2e/composer-opens-as-its-code-arrives.spec.ts`
  holds the form's chunk and slows the CPU 4x: red every run before, green after. `e2e/attachments.spec.ts` on Lane
  Staging's database passed 2 of 2 (log in `~/Documents/Work/lane-build-notes/552-fix/`).
- **Retro (#560):** `LANE_E2E_DB_DELAY_MS` slows a local database for e2e; the app Playwright starts reports nothing
  to Sentry; `pnpm typecheck` skips stale `next dev` route types; `CODING_STANDARDS.md` gains "React state".
- **Tripwire (#561):** specs import `test` from `e2e/helpers/test.ts`, which fails a test with the workspace's crash
  itself; lint refuses the old import in `e2e/**/*.spec.ts`.
- **Production (2026-12-10):** hotfixed on its own, at Nikhil's call: `hotfix/552-production` is increment 7's
  `c6cac29c` plus the fix, as `e85b1c78`. It serves `app.uselane.app` as `dpl_6CiqCfYhifX9jicdNkWEPGp5d3ev`; the
  rollback target is `dpl_D9Zr51KjNE7xKbwsfyUt4Fj4ZVZD` (tag `552-rollback-production`). Staging's domain still serves
  #523's `86725f81`; the hotfix was checked there as a deployment without the domain. Record and logs:
  `~/Documents/Work/lane-build-notes/552-fix/`.
- **Release order:** `main` has the fix only once #559 merges. A production release from `main` before that brings
  the crash back.
- About 30 local "Maximum update depth" events in Sentry (environment `development`) were this session's runs.

## December 9: Increment 7 of Better Auth: Clerk retired (#514)

Clerk was retired on Wednesday 2026-12-09. Spec [#514](https://github.com/Nikhilsharma-lab/Lane/issues/514), the
code in #516 ([PR #521](https://github.com/Nikhilsharma-lab/Lane/pull/521), commit `c6cac29c`), the run in #517. The
runbook is `docs/operations/better-auth-cutover.md` section 11; every step is on the cutover log,
[#420](https://github.com/Nikhilsharma-lab/Lane/issues/420).

- **Staging:** the increment 7 build served first, then 0056 at 2026-12-06T04:20:05Z. Passed on 2026-12-08
  ([log](https://github.com/Nikhilsharma-lab/Lane/issues/420#issuecomment-7513113944)). Twelve e2e specs that already
  failed before increment 7 were waived by Nikhil and filed as #545. Staging's Turnstile widget no longer existed in
  Cloudflare; a new one, "Lane Staging", replaced it on 2026-12-08.
- **Production:** `dpl_D9Zr51KjNE7xKbwsfyUt4Fj4ZVZD` (the same commit) promoted at 2026-12-08T10:21:52Z, then 0056 at
  2026-12-09T04:42:15Z. **That ended the Clerk rollback**
  ([log](https://github.com/Nikhilsharma-lab/Lane/issues/420#issuecomment-7540658973)); from now on, fix forward.
- **Removed on 2026-12-09, in #345 Q6's order:**
  1. the three Clerk env vars on both Vercel projects, 04:49Z;
  2. the five Clerk CNAMEs on `uselane.app`, 05:03Z;
  3. Clerk's Google redirect URIs, 05:11Z: none were left;
  4. the Clerk app's Production instance, 05:18Z: Clerk's dashboard can't delete a whole app;
  5. the Clerk account, 06:31:02Z, which took the app "Lane" and its Development instance with it
     ([log](https://github.com/Nikhilsharma-lab/Lane/issues/420#issuecomment-7542584147)).
- **The freeze ends** when the closing docs PR, #548, merges. From then on production takes feature work again.
- **Still owed:**
  - the exports, each deleted behind its own go-ahead: staging's increment 6 export by 2026-12-28, production's
    increment 6 export by 2027-01-01, staging's increment 7 export by 2027-01-03, production's increment 7 export by
    2027-01-06;
  - #545, the twelve e2e specs failing since before increment 7;
  - PR #546, which corrects runbook 11.2.7's e2e command;
  - #544, the release of #523's migrations 0057–0060. `main` after `49ceb6c9` already needs them, so don't deploy
    past `49ceb6c9` until they're applied.

## December 7 — Saying what a Request aims for: Goal cards, the metric popup, Standard metrics and the PRD rule (#523)

Spec [#523](https://github.com/Nikhilsharma-lab/Lane/issues/523) (map
[#490](https://github.com/Nikhilsharma-lab/Lane/issues/490)) is built on `metric-goal-prd`, draft
[PR #537](https://github.com/Nikhilsharma-lab/Lane/pull/537): tickets #525–#535, one branch each, then a merge of
`main` after #524's splits and a two-axis code review whose fixes are on the branch too. Not released.

- **What it built:** three Goal cards, Metric, Pass/fail check and No measurable impact, none preselected (#525). The
  metric popup over the Request form, for the main metric and guardrails (#526), as a fixed-height second sheet on a
  phone (#527). One-page Add metric (#528). Seven Standard metrics in the popup and in Settings → Metrics' Add metric
  (#529). An empty Metrics library for new workspaces, and unused starters archived in existing ones (#530). Standard
  metric switches, per person and workspace (#531). The PRD ("PRD or brief": one link or one file) on Intake and the
  Request page (#532, #533), needed before a measured Request is picked up, with the "Needs a PRD or brief" badge
  (#534). A Follow-up can copy its parent's PRD, and the page says "Same as ‹parent›’s PRD" (#535).
- **Migrations:** 0057 the PRD columns, their at-most-one check, the same-Request file key and the PRD locks. 0058 the
  four-argument `request_measurement_ready()` with the PRD; the two-argument one stays for the app deployed before
  #523, and dropping it waits in `DEFERRED.md` ("#523 DEPLOYED TO PRODUCTION"). 0059 the
  `standard_metrics_switched_off` table. 0060 archives unused, unrenamed starter metrics. Applied only by the local
  test reset so far.
- **Release order:** a verified export, then 0057–0060 on Lane Staging, verified, then production, as every migration
  goes (`AGENTS.md`). 0058 is safe to apply ahead of the deploy: until the new app is live, pickup doesn't ask for a
  PRD. Tell the pilot teams before the PRD rule reaches production: from then on, their Open measured Requests
  without a PRD can't be picked up until one is added.
- **Owed by hand:** the real phone keyboard walk of the metric popup, as a Member and an Admin on an iPhone and an
  Android phone (`docs/agents/local-browser-checks.md` §8). A PRD walk with real Storage, as a Requester, an Admin and
  a Guest: add a file, replace it with a link and with another file, download it, and copy a parent's PRD onto a
  Follow-up. Local runs fake Storage, and `e2e/attachments.spec.ts` writes to Lane Staging's.
- **Nikhil's calls on the way (2026-12-06 and 07):** the copy as built, the phone sheet's 0.86 and 0.92 heights,
  `@radix-ui/react-switch` pinned to 1.3.7, 0057's unique (id, request_id) and composite key, cancelled PRD uploads
  holding the PRD's place for up to 2 hours, and the PRD fields kept as three fields rather than one union.

## December 7 — The over-budget files split, and oxlint lints in the hook (#524)

Spec [#524](https://github.com/Nikhilsharma-lab/Lane/issues/524) and map
[#426](https://github.com/Nikhilsharma-lab/Lane/issues/426) are done in
[PR #536](https://github.com/Nikhilsharma-lab/Lane/pull/536): 32 tickets, one commit each on `token-budget-splits`,
each a pure move with its proof as a PR comment. The token budget's baseline went from 48 files to 6, and #524's
whole-repo check prints 6. Full `pnpm test`: 4,588 passed, 1 skipped.

- **What split:** the 19 Vitest files (#457–#460); 13 source files and the account-deletion runbook (#464–#476); the
  intake form's views and logic (#477, #478); the impact read model, workspace search results, metrics library and
  measurement plan fields (#479–#482); `REQUIREMENTS.md`, `DEFERRED.md`, `lane-roadmap.md` and
  `phase-0-ux-skeleton.md`, now indexes over `docs/requirements/`, `docs/deferred/`, `docs/roadmap/` and
  `docs/ux-skeleton/` (#483–#486); the token-contract check and `arc-sources.md` (#488, #489).
- **Lint:** oxlint `1.96.0`, pinned, is the only linter. The hook runs it on staged files after Biome, and CI runs
  `pnpm lint`. Config: `oxlint.config.mts`, the presets and the six dropped rules in
  `scripts/lint/oxlint-next-presets.mts`, and the syntax fences through `scripts/lint/oxlint-lane-plugin.mjs`, so
  `eslint` stays a dependency. `src/test/auth-fences.test.ts` runs on oxlint. 11 `exhaustive-deps` warnings are
  accepted; the one disable comment is `intake-form.tsx:401`.
- **What waits:** `src/lib/auth-server.ts`, `docs/operations/better-auth-cutover.md`, `scripts/cutover/test-kit.ts`
  and `kit.test.ts` until the cutover ends (#517), then a decision: split or exempt. `intake-uploads.ts` (5,452 tokens)
  until `createIntakeSession`'s closure is redesigned. `intake-form.tsx` (6,167) until a decision revisits #432's
  one-prop-per-line rule. `theme.css` stays exempt (ADR 0007).
- **Split rules Nikhil set (2026-12-06), for the next split:**
  - Re-indenting code moved into a component or function is fine. Review with
    `git diff --color-moved=dimmed-zebra --color-moved-ws=allow-indentation-change -M`. Biome joining or rewrapping a
    moved line is fine too; list each one.
  - When `react/immutability` refuses a moved write to a ref that now arrives as a parameter, name the parameter
    `<name>Ref` inside the part only. No disable comments.
  - New `exhaustive-deps` warnings from refs or setters becoming hook parameters are accepted and listed.
  - A part may import the original at runtime one way when it shares helpers kept there. A cycle is a stop-and-ask.
  - A constant moves beside its only runtime user when keeping it would make a cycle.
  - Walks use the made-up `.env.local`.
  - Practice since #457: when adding `export` would make Biome rewrap a moved line, export through one
    `export { … }` list at the end of the file.
- **A slip:** the walks for #470 and #474 used a copy of the main checkout's `.env.local` (DATABASE_URL on the local
  database), which the work's brief ruled out: one real invitation to Resend's test address, and real Anthropic and KV
  calls for the AI check. Both reset to the made-up template; no value reached a proof.
- **Open:** the PR's "For Nikhil to confirm" list.
- **Local tests:** a stopped run on macOS leaves its lock in `/tmp/lane-test-run-locks`, which automatic recovery
  refuses (`kern.boottime`'s microseconds drift). Remove it by `docs/operations/local-test-databases.md` step 4.

## December 5 — The e2e files split under the token budget (#499)

Spec [#499](https://github.com/Nikhilsharma-lab/Lane/issues/499) is closed: all eleven e2e files on the token budget's
baseline split as pure moves, and none is left on it. [PR #504](https://github.com/Nikhilsharma-lab/Lane/pull/504)
carries #500–#502, [PR #512](https://github.com/Nikhilsharma-lab/Lane/pull/512) carries #503, and
[PR #508](https://github.com/Nikhilsharma-lab/Lane/pull/508) renamed `page-quality.md` and `linear-primitives.md` as
dated records first (#487). Map #426 lists the decision.

- **Shapes:** a spec with several tests becomes `<original>-<behaviour>.spec.ts` parts with a `-fixtures.ts`; a spec
  whose one test is over budget keeps its path, test and step titles, and its step bodies move to `-steps.ts`
  modules; a helper keeps its path and the names others import, with stem-prefixed siblings.
- **Perf:** `perf.spec.ts` is now eight `e2e/perf-*.spec.ts` parts and `perf-fixtures.ts`. Both perf patterns in
  `playwright.config.ts` are `/[\\/]perf-[^\\/]+\.spec\.ts$/`. Serial mode covers one part, not the whole run.
- **Running specs locally:** compare base and head with `--workers=1`. With 4–5 workers, timing tests fail on both
  sides ("the Requests list hands focus back to the row…" failed 8 of 8 on `main`). Perf runs need a quiet machine:
  at load ~17, sidebar filters at 4x failed on both sides; at ~8 it passed on both. "C opens the composer… at 4x"
  misses its 100 ms budget on `main` too.
- **Worktrees:** `--list` needs `NEXT_PUBLIC_SUPABASE_URL` when there is no `.env.local`; the main checkout's
  `.env.local` has no `BETTER_AUTH_SECRET`, so local runs pass one from the shell.

## December 4 — Increment 6 of Better Auth: production moved from Clerk (#410)

Production (`app.uselane.app`) moved from Clerk to Better Auth on Friday 2026-12-04 and was accepted the same day,
after the 8-step smoke test (runbook 6.2). Staging moved first, on 2026-11-30; its gate passed on 2026-12-03, and it
was rebuilt from production's commit on 2026-12-04. The runbook is `docs/operations/better-auth-cutover.md`; the
cutover log is [#420](https://github.com/Nikhilsharma-lab/Lane/issues/420), one comment per environment:
[production](https://github.com/Nikhilsharma-lab/Lane/issues/420#issuecomment-7433006381),
[staging](https://github.com/Nikhilsharma-lab/Lane/issues/420#issuecomment-7370496266).

- **Build:** commit `41e2b23bc8d3b3ded4832a1aa8367524b55a1cb6`. The window promoted `dpl_Ay1yPpgBqJVdCrenKbxZKLaGkf52`;
  production now serves `dpl_8sm9QL8Gc1B6dBmVFiSgM8YFMJ45`, the same commit deployed again at 09:54 UTC (below).
- **Outage:** 2 minutes (08:22–08:24 UTC).
- **Rollback target:** tag `better-auth-rollback-production` (commit `24e077e0`), deployment
  `dpl_Fn9W5LYHvQq2LZEjDV1vNEg4pHxK`. Production has been deployed again since the promote, so a rollback now uses
  runbook section 7's fallback, not Vercel's Instant Rollback.
- **Acceptance date: 2026-12-04**, recorded in the runbook's section 1. Increment 7 has no waiting period
  (Nikhil, 2026-12-03, #349): it starts once every increment 6 issue is closed and Nikhil gives his written go-ahead,
  not given yet. The staging export is deleted by 2026-12-28 and production's by 2027-01-01 (day 28).
- **The freeze is on** (#335 Q11): production gets only cutover fixes until increment 7 ends. Feature work keeps
  merging to `main`, which deploys nothing.

**After the window.** Production's Upstash Redis (the AI review rate limit and the Inbox email pause) had been
archived by Upstash for inactivity, so AI review failed closed ("Review unavailable right now") until 09:54 UTC.
Fixed by connecting another Upstash database to production's KV names and deploying `41e2b23b` again; Better Auth
wasn't involved. The cutover log's "After the window" has the rest, including about 20 minutes on a wrong build before that
redeploy (it only failed closed; nothing was written).

**Account deletion.** The smoke test's cleanup (workspace B and three plus-address accounts) is the first record in
`docs/operations/account-deletion.md` section 8. Statement 9 of `delete-person` was left out for the three accounts:
plus-addresses share the owner's Free Requests key, so it would have replaced the key on Nikhil's own workspace. 3.3
now says when to leave it out.

**The docs PR for #417 (docs only):** `AGENTS.md`, `PRODUCT.md`, `REQUIREMENTS.md`, `lane-roadmap.md`, `DEFERRED.md` and ADR
0008 say production runs Better Auth since 2026-12-04; the FREE PILOT checklist's split and isolation lines (and
their copies in the roadmap's §3a) are ticked from the cutover log. `DEFERRED.md`'s "Sign-in form speed" entry is
removed by its own rule: staging's speed check (2026-12-03) measured phone sign-in at 2.40 s and sign-up at 2.31 s,
inside 3.5 s.

**Increment 7 owns** (once Nikhil gives the go-ahead): removing the `@clerk/*` packages and env names, `0056` (dropping
`profiles.avatar_url`), the Clerk CNAMEs, Clerk's Google redirect URIs, the Clerk app and account, and deleting the
production export by 2027-01-01. Code comments that still say "until increment 6" (`src/lib/auth-server.ts`,
`src/lib/feature-switches.ts`, `src/app/api/auth/[...all]/route.ts`, `.env.example`) can go with it.

**Follow-ups:** a free Upstash database can be archived again when production is quiet (and this one is shared with
local development); delete the stray PR's preview deployment; turn off Git previews for the production project;
delete the spare production Turnstile widget.

## December 3 — A pre-commit hook: Biome, TypeScript 7 and a 5,000-token file budget

Two stacked branches, not pushed: `pre-commit-prettier-token-budget` (the hook) and `biome-format-repo` on top (the
whole repository formatted once, and CI's format check). Nikhil set the hook's budget at three seconds.

`.husky/pre-commit` runs TypeScript 7 over the whole project (`tsconfig.pre-commit.json`) while lint-staged formats
staged files with Biome, twice, since Biome's first pass doesn't always settle, and `scripts/token-budget.mjs` fails
any staged code or doc over 5,000 tokens (bytes / 4) with how to split it. About 1.5–2s once warm; the first commit
after a branch switch or pull takes longer while TypeScript rebuilds its cache. The tests stay in CI. Lint now runs in
the hook too: oxlint lints the staged files (#462), where ESLint alone took the hook to 3–4s. `typescript` stays 5.9 for Next's build, which loads TypeScript's JavaScript API and 7 ships none; TypeScript 7 is
`typescript-7`, called by path, and `pnpm typecheck` names 5.9's `tsc`, because both packages ship one. Source-text
tests now hold however lines wrap. The 61 files already over the token budget are listed in
`scripts/token-budget-baseline.json` and pass until split; whoever splits one takes it off. `theme.css` (ADR 0007) and
dated records (any doc whose filename carries a date) are exempt for good. Once the format lands on `main`, its commit
goes in `.git-blame-ignore-revs`.

## November 25 — Increment 5 of Better Auth built: the switch from Clerk (#383)

[PR #406](https://github.com/Nikhilsharma-lab/Lane/pull/406), a draft, on `better-auth-increment-5` (closes #383 and #387–#405); not merged. **Nothing is deployed:** no Vercel env set, no migration applied to a hosted database, and nothing is promoted except through increment 6. Approved on #349: increment 5 (2026-11-23); Lane's server door and Have I Been Pwned's check on a first password (2026-11-24); Better Auth's unused routes off and 30 invitations a day per person (2026-11-25).

Better Auth is now Lane's only authority for accounts, sessions, workspaces, memberships, roles and invitations. `readSession` answers from it in one query; the proxy sends a visitor without a session cookie to sign-in; increment 4's screens are mounted on `/login`, `/signup`, `/forgot-password`, `/reset-password`, the new `/invite/[id]`, `/onboarding`, Settings → Profile, Workspace details and Members; all four roles can be invited in every workspace. Confirming an email signs you in (`autoSignInAfterVerification`). The app frame asks after each in-app move whether the person is still in its workspace with its role, and loads in full if not (#402). No file under `src/` imports `@clerk/*` (lint); the packages and env names stay until increment 7. A production server doesn't start without all six Better Auth, Google and Turnstile names (#398). For Build 9's scripts, the Server-Timing step `clerk` is gone: the session read, now a database query, is `session`. The e2e suites run on a test-only Better Auth instance in `e2e/`, pinned to staging by a fingerprint of its secret.

The code review's fixes are in:

- every Better Auth route Lane's browser client doesn't call answers 404, and a test reads Better Auth's own route table so an upgrade can't open one (`DISABLED_PATHS` in `src/lib/auth-server.ts`);
- leaving, removing and role changes take turns per workspace (`src/lib/membership-turn.ts`), so two Admins at once can't leave it with none;
- one person sends at most 30 invitations in 24 hours, counted from the invitation rows (`src/lib/invitation-allowance.ts`; no new table);
- names are one line of plain text, at most 100 characters (`src/lib/name-rules.ts`), and emails clean stored ones;
- an accepted invitation says so to someone signed out, or not in its workspace, instead of "already in".

The browser walk (local database, production build) and its fixes are in #405's closing comment, one line per #346 state. Walk recipe: `docs/agents/local-browser-checks.md`. Final numbers: unit 4389 passed, 1 skipped; test:ui 1673. First load, gzip: `/settings/profile` and `/settings/members` 329,401 bytes each, from Build 8's 408,665 (limit 408,713). `/invite/[id]` was added to the bundle baseline (235,468 bytes); no other entry changed. The one full e2e run, local-database mode, production build: 135 of 150 passed, 15 failed. Ten met a race in the tests with React's hidden streamed copy, seen as often on the build before the review fixes; they now wait for it (`e2e/helpers/streamed.ts`) and pass, four times each. Four passed when rerun alone, cause not established. One is #408, kept failing. Each is named in #405.

**A slip:** during the walk an agent started `next dev` twice with Lane Staging's `DATABASE_URL`, because `next.config.ts` loads `.env.local` over the shell's. Each start made one `SELECT` on `rate_limit`, which failed (staging has no such table); it wrote nothing. Its earlier builds had the same value loaded, with no query seen and no further check made. The recipe now takes the hosted database out of a copied env first.

Still owed, in order:

- Nikhil's Google round trip with the local client (exact commands in #405). Lane's side is covered by tests and a stand-in for Google.
- Nikhil's read of the PR's "For Nikhil to confirm" and proposed lines.
- VoiceOver, a physical phone, and the real Turnstile widget (the walk used Cloudflare's test key).
- Increment 6: every staging run (the e2e suites have run only in local-database mode), a real Turnstile key on staging, the speed check, the Privacy and Terms effective dates, and the cutover.
- Not from this increment: #408, a missing Metric's tab reads "Settings · Lane" on a production build (on `main` too, measured in #405), and #407, the Reviewers picker's overlapping rows.

Build notes are in `~/.claude/lane-notes/better-auth-inc5/`, the walk's screenshots and specs in `~/Documents/Work/lane-build-notes/inc5-405/`.

## November 23 — Increment 4 of Better Auth built: Lane's own auth and account screens, unmounted (#376)

[PR #382](https://github.com/Nikhilsharma-lab/Lane/pull/382) on `better-auth-increment-4` (closes #376–#381); not merged, nothing deployed, no Vercel env set. Approved on #349 (2026-11-22), with three dormant additions to its file list: Lane's browser auth client (`src/lib/auth-client.ts`), the Turnstile widget (`src/components/auth/better-auth/turnstile-widget.tsx`, no npm package) and the optional `NEXT_PUBLIC_TURNSTILE_SITE_KEY`. What's built, all in Arc and none of it mounted:

- in `src/components/auth/better-auth/`: sign-in and sign-up (one form, #346 layout A), the shared code step (Arc `otp-input` from the registry, `motion` → `m`, recorded by SHA-256 since the registry has no version), forgot and reset, the invitation page's states (#346's nine plus `closed`), and Onboarding's workspace step;
- in `src/components/settings/`: Profile's account section (name, password, Google, signed-in devices) and the workspace name, Leave and Remove rows; the Members view gains an optional `remove` and renders byte for byte as before without it.

No route imports any of it, and lint refuses it (`DORMANT_VIEWS`, `BROWSER_AUTH_CLIENT` in `eslint.config.mjs`); no shipped page loads Turnstile's script or calls `/api/auth`. Every client call and view callback answers one shape, `AuthAnswer` (`src/lib/auth-answer.ts`). The code lifetime moved to `src/lib/auth-code-rules.ts`, the only `auth-server.ts` edit. `package.json`, the lockfile, the Clerk screens and today's recovery flow are unchanged; no migrations. Typecheck, lint, design:check, `pnpm test:ui` (1561 tests) and the full unit suite (3938 passed, 1 skipped) pass.

Nikhil decided before merge (2026-11-23): every proposed word in the PR's table stands, plus two new lines, `GOOGLE_ALREADY_LINKED` ("That Google account is already connected to another Lane account.", for the redirect's `account_already_linked_to_different_user` after Connect Google) and "<name> was removed from <workspace>." in the Members status line after Remove; sign-up's header Sign in now carries the typed email too. The calls stand: one answer shape (`{ ok: false, code }`), sign-up lands on the return address or else Onboarding, the 30 s code wait is per address, the tenth invitation state, Google first on sign-up, Settings' own "Google didn’t connect" line, and "then try again" for a full workspace. Better Auth 1.7.26's `autoSignInAfterVerification` is turned on in increment 5, not here. For increment 5: the browser walk checks focus, 390 px, zoom, reduced motion and Turnstile's look; `/login` reads `redirect_url`, `email` and `start`. Build notes are in `~/lane-inc4-notes/`.

## November 22 — Increment 3 of Better Auth built: the dormant Better Auth server (#369)

[PR #375](https://github.com/Nikhilsharma-lab/Lane/pull/375) on `better-auth-increment-3` (closes #369–#374); not merged, nothing deployed, no Vercel env set, `0055` applied to no hosted database. Approved on #349 (2026-11-21). `better-auth` 1.7.26, pinned exactly. `src/lib/auth-server.ts` builds one Better Auth instance on first use (email and password, email codes, Google, organizations with Lane's four roles and no Owner, Turnstile, Have I Been Pwned, database rate limits, 7-day sessions, no cookie cache). `/api/auth/[...all]` answers 404 and runs no query while `BETTER_AUTH_SECRET` is unset or blank. Lane's hooks there:

- an allow-list of the four roles, on both invitation and role change;
- "No Lane account uses this email." for an unknown address;
- 3 codes per address per 10 minutes, keyed by a SHA-256 of the address;
- a failed send answers `CODE_NOT_SENT`, `SIGN_UP_CODE_NOT_SENT` or `INVITATION_NOT_SENT`, through a per-request store, so concurrent requests keep their own answers;
- pictures and workspace logos are always blanked.

`src/lib/auth-error-copy.ts` maps every code the route tests meet to Lane's words; nothing falls to the generic line when Lane can tell what happened (Nikhil, 2026-11-22). `src/lib/better-auth-session.ts` returns the seam's `Session` in one query and trusts the active workspace only with its member row; nothing imports it, and `readSession` is unchanged. Migration `0055` only adds: six locked-down tables, plus columns on `profiles` and `organizations` and a unique index on `profiles.email`. #349's runbook now checks for duplicate emails, ignoring case, before applying it. Unit tests (3561), typecheck, lint and design:check pass.

Nikhil's decisions (2026-11-22): codes are stored hashed. Have I Been Pwned still refuses the password when it can't answer, but gives up after 3 seconds and answers `PASSWORD_CHECK_UNAVAILABLE`. Turnstile stays (sign-up, code sends and reset only); increment 6's speed check measures it. `TOO_MANY_CODES` words confirmed. The other proposed words are listed in the PR for his confirmation. Reported, not fixed: a Member who sends `owner` is told Lane has no such role rather than that only an Admin can invite; AGENTS.md and ADR 0001 still describe Clerk until increments 5 and 7. For increment 4: after a failed sign-up send the account exists unconfirmed, so "try again" there means resending the code. Build notes are in `~/.claude/lane-notes/better-auth-inc3/`.

## November 21 — Build 9 of #256 finished: final speed check, Cache Components stays deferred

[#291](https://github.com/Nikhilsharma-lab/Lane/issues/291) closed, and with it the whole UI polish plan [#256](https://github.com/Nikhilsharma-lab/Lane/issues/256) (all nine builds live, every sub-issue closed). No code change. Measured live on `main` 24e077e0 (`dpl_DqwL1puqUn3CyWUiftVtSsrzsXZp`, Nikhil's workspace, his session, read-only) and on staging (same commit, "Lane speed check" workspace) by the #227 method; full table, causes and decision in the [#291 results comment](https://github.com/Nikhilsharma-lab/Lane/issues/291#issuecomment-7061494472). Clicks, Settings from the account menu and desktop first visits meet their targets and are far faster than on 2026-10-26; sign-in on a returning desktop visit is 0.93 s (this run is also Build 8's live re-measure). The server renders every page in 140 ms or less; the misses are in the browser. The "first byte about 30 ms" in earlier reports was Vercel's 103 Early Hints; the page's real first byte is about 0.3 s, and later measurements use that.

Nikhil's decisions (2026-11-21, "go with your recommendation"): Cache Components stays deferred, with a new trigger (`DEFERRED.md`, #367). Fix as its own build, on its own go: [#366](https://github.com/Nikhilsharma-lab/Lane/issues/366), the Request page's three browser reads in series (returning usable 0.8 → 1.86 s, the one regression), Members' member list from Clerk in the browser, and the straight-click Request preview. Decide later (`DEFERRED.md`): a Lane-drawn sign-in form (phone 5.5–5.8 s; the Sign-in form speed trigger fired) and the phone first-load code diet (phones 3.5–4.0 s against 3.5 s). Accepted for now: returning desktop first paint (0.51–0.62 s against 0.5 s) and the first C, ⌘K or / on a slow device. Left out by Nikhil's choice: Speed Insights field data (the Hobby CLI reads only 7 days) and the staging Mark Done and mark-read timings (no In progress Request or unread item on staging).

Production still runs 24e077e0; `main` has since taken the Better Auth increments (#357, #364) and retros, not yet deployed, pending Nikhil's call. Build 9's notes, scripts and raw runs are in `~/Documents/Work/lane-build-notes/b9/` (`prep.md`, `diagnosis.md`, `live-run/`, `staging-run/`).

## November 21 — Retro on increment 2: handoff habit, PR criteria, review standards

Branch `chore/358-retro`, merged after #364. AGENTS.md now says every build, increment or retro adds a dated entry here (the old "when switching tools" wording let #364 miss it). `docs/agents/issue-tracker.md` puts criteria about the PR itself on the spec issue, since no ticket's agent writes the PR. A new `CODING_STANDARDS.md`, read during review, has two judgement rules from the #358 review: fixed email subjects and From names, and an adapter owns the parsing of its result format. Outside the repo: the wizard skill now asks for third-party facts to be fetched and cited, and implement-spec fast-forwards without a merger subagent. Three merged agent worktrees were removed.

## November 21 — Increment 2 of Better Auth built: the dormant auth-email sender (#358)

[PR #364](https://github.com/Nikhilsharma-lab/Lane/pull/364) on `feat/358-auth-email` (closes #358, #360–#362); not merged, nothing deployed. `src/lib/auth-email.ts` `sendAuthEmail` sends the sign-up, sign-in and reset codes and the invitation as plain text through the existing Resend adapter and returns sent or couldn't-send; nothing imports it, and it sends nothing until `RESEND_API_KEY` and `LANE_AUTH_EMAIL_FROM` are both set (`env.ts` warns when only one is). The invitation subject is fixed, so inviter-typed text never reaches a subject line. `src/lib/email-pause.ts` holds Inbox email until 00:00 UTC once Resend refuses any send (one expiring Upstash key, client shared with the AI rate limit in `src/lib/upstash.ts`); Inbox delivery holds Email items unclaimed while paused, only when `LANE_EMAIL_DELIVERY` is really sending. Unit tests, typecheck and lint pass. No migrations, routes or tables; Better Auth isn't installed.

#363 is done: the July 2026 Resend account (Free) has `mail.uselane.app` verified beside the old `uselane.app` domain; `send.mail` is a CNAME to Resend's servers (no Amazon SES records), DKIM is `resend._domainkey.mail`, and `_dmarc.uselane.app` is unchanged. `LANE_AUTH_EMAIL_FROM` will be `Lane <auth@mail.uselane.app>`. A local key is only in the git-ignored `.env.local`; staging and production get theirs in increment 6. Still Nikhil's: the invitation couldn't-send wording and curly versus straight apostrophes (both in the PR).

## November 21 — Retro on increment 1: checks and worktree setup

Branch `chore/350-retro`. Lint and typecheck skip the git-ignored `backups/` and `.claude/` (agent worktrees), which had failed local runs in the main checkout; `pnpm typecheck` runs `next typegen` first so a stale `.next/types` can't fail it. The #356 rule also refuses a dynamic `import("@clerk/nextjs/server")` outside the seam. The seam's Clerk-side test is now `src/lib/session.test.ts`. `.worktreeinclude` copies `.env.test` into new worktrees; `docs/agents/worktrees.md` (pointed to from AGENTS.md) covers worktree setup and gates, and `docs/agents/issue-tracker.md` asks for conflicting ticket criteria to be resolved before publishing. AGENTS.md's guard line now names the session seam and still says Clerk `auth()`, so #333 Q20's switch-day edit stands.

## November 21 — Increment 1 of Better Auth built: the session seam on Clerk (#350)

[PR #357](https://github.com/Nikhilsharma-lab/Lane/pull/357) merged as `main` `da1e7d28` (closes #350–#356); nothing deployed. Every read of who is signed in, their workspace and role goes through `src/lib/session.ts` (`readSession`, `readAccount`, `sendToSignIn`), still on Clerk. Unit tests fake the seam instead of Clerk's session; only `src/lib/session.test.ts` (named `clerk-auth-guard.test.ts` until the retro below) stubs Clerk's `auth`/`currentUser` or uses `org:*` role keys for a session. The five tests that stub only `clerkClient` (billing, billing webhook, e2e safety) and every e2e file are unchanged from `main` `7be98925`. A lint rule in `eslint.config.mjs` (#356) refuses `auth` and `currentUser` from `@clerk/nextjs/server` outside the seam and its Clerk-side test; `clerkClient` stays importable, and the dialog and link rules still apply everywhere they did. Unit tests, typecheck, lint and design checks pass. No migrations, routes or tables; ADR 0001 stays in force and ADR 0008 stays proposed.

Still owed, once every PR from the #349 plan is merged (Nikhil's call; #357 went in early at his request): the staging e2e run (the `clerk-*` suites, onboarding, first-run, isolation and attachments, with no e2e edits) and production promotion under the normal release rules. A few `it.each` titles now print Lane roles (`guest`, `member`) where they printed Clerk keys; Nikhil chose to keep them (2026-11-21). The Build 8 live re-measure (#290, before increment 6) should run against a build that includes this increment.

## November 19 — Build 8 of #256 released (Settings, sign-in and onboarding)

[PR #340](https://github.com/Nikhilsharma-lab/Lane/pull/340) merged as `main` `c01626a8`; staging `dpl_A59efeuFPmadpFSQSBbUC5xaWFQb`, production `dpl_9usLkcvZ7hx3yYdP5kzKSLuRT6SQ`. Closes #287–#290. Settings reads as a page heading and purpose line over row groups in every section; "/" opens search from first paint (a small inline script in the Settings frame); Role saves in place and survives being offline; Invite people is one dialog with separate empty and bad-address messages from one shared email rule; Metrics gets Archive with Undo, a red Merge confirmation and "Add how it's counted" for a metric without a definition, with a server guard that refuses to replace a saved one (#318); Add metric has Cancel on both steps, Back on step 2 and "Add metric" as title and final button. Billing says Lane is free during the pilot and doesn't fetch seats or invoices until `LANE_BILLING_ENFORCED`; its line, heading and search follow that switch. Clerk's screens say "Sign in to Lane" / "Create your Lane account" with no subtitle and "workspace" for "organization", through Clerk's appearance and localization options only (@clerk/ui 1.33.1 pin kept). Create workspace fits a phone and starts unnamed; the sign-in error screen reports; Terms and Privacy say "Request AI check", effective 19 November 2026. No migrations, routes or tables. Check page with before/after screenshots is on `checks/build-8`, which has Vercel builds switched off (`vercel.json`).

Nikhil's decisions: D7, Clerk's organization creation defaults (and email-domain detection and the name template) are off on both Clerk instances, set through Clerk's Backend API, with before-states in the build notes; the onboarding browser test requires an empty name. Speed fix 6 (sign-in form load) is deferred in `DEFERRED.md` (Sign-in form speed); a returning visit is about 1.05 s on staging. The Members self-role line stays, tied to your own disabled role with `aria-describedby`; the paid-seat Cancel is secondary. "Guests and Viewers are free." in the Billing plan text stays until #315.

Speed: staging, back to back against Build 7, no page slower; Billing's desktop first visit 3.72 → 2.40 s, Members 4.04 → 3.41 s. `/settings/profile` and `/settings/members` have 48 bytes of first-load headroom: the next Settings frame change must move code out of the first load. Still owed: the live re-measure (#290), run by Nikhil with `~/Documents/Work/lane-build-notes/live/live-check.mjs` (Build 6's live run is kept in `live/b6-run/`).

## November 17 — Build 7 of #256 released (New Request, instant Create, Inbox and Impact)

[PR #339](https://github.com/Nikhilsharma-lab/Lane/pull/339) merged as `main` `1e8181a9`; staging `dpl_4SS3SynnEX16ohHMEL4qYCWLcGy2`, production `dpl_5eFJwUfmhYSm7Hss7TVAKMqy7yUL`. Closes #282–#286. New Request's goal is two Arc radio cards; Create closes at once and the new row shows under its typed title until saved, reopening the composer with the draft if refused; a Request is named by its typed title everywhere except the Request page; the Inbox gets its own placeholder, local dates from first paint and the open item in the address; Impact's tabs and teammate list live in the address, results read against the goal, and the chart has a fixed height and a three-item legend. No migrations. Check page screenshots are on `checks/build-7`.

Nikhil's decisions: the two goal cards replace #306's dropdown (#242); one `canCreateRequests` rule (everyone but a Viewer), so Guests still file Requests until #314 / #316. `/inbox` is close to its first-load limit (94 bytes after Build 8).

## November 15 — Build 6 of #256 released (Request detail, Journey, release and closing)

[PR #337](https://github.com/Nikhilsharma-lab/Lane/pull/337) merged as `main` `64d30e4d`; staging `dpl_GeEGeHeWGg4K1isAybsmu96eot1r`, production `dpl_HQs6DtwggFSq2ugf21pbQzFFXmah`. Closes #277–#281 and #309. Pick up and Mark Done show the next state at once and a greyed Pick up says why in text; the Journey follows the live Request, opens every action in one popup with one main button per step, and offers Reopen for 15 minutes after Done; one release form with Arc's date picker; red named Close buttons, results read against the goal, and reviewer and Same problem changes that apply at once and undo if refused. No migrations; two new Server Actions (`restoreReviewer`, and Build 5's `refreshRequestList`). Check page with before/after screenshots is on `checks/build-6`.

Nikhil's decisions: Guest-only polish is dropped because the approved Guest change (#311/#316) deletes it, keeping the general text reason for a greyed Pick up and a browser test that a Request without a goal can't be picked up; the release audience uses the measurement plan's label, shown and saved, with old release records left as stored; #309 (2026-11-12): a No measurable impact Request offers no Record release and its Requester closes it as Closed without a result, "Can’t be measured". Releasing operational work without a window is the open decision now in `DEFERRED.md` (RELEASED OPERATIONAL WORK). Orchestrator calls reported to Nikhil: Reopen is computed from the saved Done time under the existing undo rule, B24 is moot since #307/#308, and result phrasing ("Reached 47%, 8 points short of the goal") lives in one module Build 7's #282 extends.

Still owed: the live re-measure of Builds 5 and 6 on production, being run now. Build notes, scratch and worktrees now live in `~/Documents/Work/lane-build-notes` and `~/Documents/Work/lane-worktrees`, not `/tmp`, because macOS purges `/tmp` files that haven't been read for three days. The shared browser-test lock is `~/Documents/Work/lane-build-notes/e2e.lock` (see `e2e-lock.md` there).

## November 12 — Build 5 of #256 released (Requests list and Request preview)

[PR #330](https://github.com/Nikhilsharma-lab/Lane/pull/330) merged as `main` `47589033`, production `dpl_BdsHDUkesRWX5Q8Xe9hVPkqzsrqe`. Closes #272–#276. Each group shows 25 with its own Show more instead of page numbers; the preview and summary sit beside the list at 1280px+ with a mouse; rows, status pills and empty lines are cleaned up; order, grouping, folded groups and Show more live in the address so Back restores the place; saved views apply at once with Undo; first run reopens at the step left on. Follow-up [PR #336](https://github.com/Nikhilsharma-lab/Lane/pull/336) (`7a807e01`, production `dpl_BBh7zD7rCFUHnn8qshmJjLTLUrnM`): the list refreshes once only when returning to a hidden tab, and the Guest "Waiting to be taken on" badge ends in "…" inside its column. Check page screenshots are on `checks/build-5`.

Nikhil's decisions: the preview follows #240 (1280px+ with a fine pointer, slides 0.2 s in and 0.15 s out, no movement under reduced motion); first-run Back unmarks the later steps, with no migration or browser storage; Turbopack `maxMergeChunkSize` raised to 250 KB; Build 5 released before its check page was finished, then the two follow-up fixes shipped together, staging first. Still owed: the live re-measure with Build 6 (above).

## November 3 — Approved palette release

Nikhil explicitly requested production deployment. Release prepared on `codex/lane-palette-release` from current main `8d643870` in `/private/tmp/lane-palette-release`, preserving the original dirty checkout. Ships the approved Lane palette, Request pane/Arc conversation, and guarded Project deletion. Settings/Profile/Members prototypes remain planning only. Full regression: 2,974 passed (one skipped), UI: 1,040 passed; production build, lint, design/source/brand, architecture safety and measured bundle checks pass. See `docs/design-system/2026-11-03-palette-release.md` for scope, bundle waiver and evidence limits.

## November 3 — Existing Settings build tickets refined; blockers retained

Nikhil explicitly chose “keep the existing two tickets and blockers, go ahead and update them”. Updated the bodies of [Settings headings over row groups, and Billing tells the truth while Lane is free](https://github.com/Nikhilsharma-lab/Lane/issues/287) and [Members, Metrics and getting around Settings](https://github.com/Nikhilsharma-lab/Lane/issues/288) with the accepted spec scope and verifiable criteria. Every original body/criterion was preserved; added concrete layout, callback, permissions, persistence, role/pricing reconciliation and verification requirements.

Verified saved bodies, unchanged labels, both OPEN and native blockers unchanged: Settings row groups waits on the Build 7 check/release ticket; Members waits on the entire Settings row-group/Billing ticket. This latest explicit decision supersedes the spec's allowance for earlier partial progression: finishing only frame/Profile does not bypass the whole-ticket Billing gate. Existing Build 8 parent and release gate retained. No duplicate tickets, splits, reparenting or parent-issue edits; no product implementation in this session.

## November 3 — Consolidated Settings build spec published

Nikhil invoked to-spec to turn the completed map into a build spec, reusing existing build tickets and preserving Billing/Metrics obligations. Published [Integrate the accepted Arc Settings, Profile and Members designs](https://github.com/Nikhilsharma-lab/Lane/issues/325), labelled ready-for-agent; saved body and label verified. Existing test seams were already accepted in the implementation-sequence decision, so no repeat approval was requested.

The spec reuses the existing Settings row-group and Members/Metrics build tickets. No duplicate implementation tickets or reparenting. Settings/Profile comes first, Members second; original residual acceptance criteria and Build 8 release gate remain. Cross-links are recorded on both build tickets and the completed map.

Important reconciliation: [Guest becomes the one free role, 2 Free Requests, seats from one](https://github.com/Nikhilsharma-lab/Lane/issues/311) remains a separate approved product change with its existing children. Current runtime still has Guest and Viewer separately. The Settings UI must describe effective shared rules, then reflect read-only Guest and Viewer retirement when those changes land; no fixed four-role fixture or independent authorization model. Whichever change lands second verifies combined controls/guide and pricing explanations. Later user instructions supersede that older spec's assumption of Better Auth before launch: Clerk stays, migration timing and replacement provider are undecided. This correction does not revoke Guest/pricing decisions.

This session published planning artifacts only. No product code, database, membership, deployment or auth migration changes. Read the published spec before implementation; do not treat accepted fixture screenshots as real-app verification.

## November 3 — Settings implementation sequence accepted

Nikhil answered “yes to both” for [Agree the Settings implementation sequence and verification boundary](https://github.com/Nikhilsharma-lab/Lane/issues/323#issuecomment-6596506763). Resolution published and decision closed. All three map children are resolved; no design questions remain inside the accepted destination.

Implementation order: Settings frame/Profile first, then Members. Reuse existing Clerk data/callback adapters and server guards; no auth migration or generic auth framework. The accepted Members role guide stays collapsed at the bottom. Preserve permission flags, paid-seat confirmation, lazy Members mount and drafts across existing in-place Settings switches; Metrics remains a separate route without a new draft-persistence promise.

Handoff pointers are posted to the existing Settings row-group and Members/Metrics build tickets. Their remaining Billing/Metrics obligations and the Build 8 release gate remain open. Required proof: automated loader/action/authorization checks, token checks and production build; real app themes/widths/keyboard/focus/states/offline rollback; controlled local-database and Clerk development test-account checks. Fixture, local and hosted evidence remain distinct. No production implementation, deployment or provider mutations occurred in this planning session.

## November 3 — Members/Invite A accepted with read-only role guide

Nikhil explicitly invoked [Review the Arc Members list and invitation flow](https://github.com/Nikhilsharma-lab/Lane/issues/322).
Claimed to Nikhilsharma-lab; Nikhil accepted A — Stacked groups. The prior
Settings/Profile A acceptance is used. Both design decisions are now closed as completed.

Preview: http://127.0.0.1:3232/settings/members?variant=A (server session 63293).
A = stacked groups, B = invitations beside the list, C = combined directory.
Source/provenance/verification: `/Users/nikhilsharma/.codex/visualizations/2026/11/02/01a19a52-3374-77f2-bd8c-5e59e18ec977/members-prototype/README.md`.
Actual Arc Team members/Invite people source was consulted and adapted to Lane's
single-invite contract. All mutations are fixture-only; no Clerk/network writes.
Typecheck, lint, build, token audits and documented responsive/interaction checks
passed within that boundary. Build retains a prototype bundle-size warning.
Captured locally on `codex/prototype-members-a` under
`/private/tmp/lane-members-a/prototypes/members/`. No production edits, push or deployment.
Nikhil also asked about Arc Roles and permissions. Its official source provides an
editable permission matrix, role duplication and a save bar, which are explicitly
outside this map's fixed-role scope. Nikhil approved a read-only role guide inside
Members; it is added as “What each role can do”, with Lane-derived permissions,
custom-role availability explanation and a horizontally scrollable table on phones.
Keyboard toggling/scrolling and 390px page fit were checked. No editable permissions.
Latest hierarchy correction: the role guide is below People, Pending invitations and management controls, collapsed by default. Browser keyboard checks and the final Vite build pass.
Nikhil explicitly requested tracker closure: [Members resolution](https://github.com/Nikhilsharma-lab/Lane/issues/322#issuecomment-6596197967) published, issue closed completed, and map #320 updated. Production implementation remains separate.

## November 3 — Settings/Profile A accepted; decision closed

The decision [Review the Arc Settings frame and Profile composition](https://github.com/Nikhilsharma-lab/Lane/issues/321)
is claimed by Nikhilsharma-lab. Nikhil accepted A — compact grouped rows. Three local
variants are available at http://127.0.0.1:3231/settings/profile?variant=A
(change A to B or C, or use the bottom arrows). A uses compact grouped rows,
B a profile summary with open rows, and C section labels beside controls.

Source and evidence: `/Users/nikhilsharma/.codex/visualizations/2026/11/02/01a19a52-3374-77f2-bd8c-5e59e18ec977/settings-prototype/README.md`.
Vite server exec session: 92610. Actual Arc Settings page/Command source and shared
Lane components/tokens were used. Build and token audit pass; browser checks cover
responsive widths, themes, search/focus, simulated role failure/retry, permission
navigation and lazy Members fixture state. Provider handoffs and saves are simulated.
This is not signed-in backend verification or production implementation. A is
captured on local throwaway branch `codex/prototype-settings-profile-a`, commit
`c518e969`, at `/private/tmp/lane-settings-profile-a/prototypes/settings-profile/`,
including the compiled dependency snapshot. No push or production code changes.
Automatic approval review initially blocked the tracker update. Nikhil subsequently explicitly requested closure of both accepted decisions. A concise [Settings/Profile resolution](https://github.com/Nikhilsharma-lab/Lane/issues/321#issuecomment-6596194608) is now published, issue #321 is closed completed, and map #320 records both accepted directions.

## November 3 — Settings and Members Wayfinder map charted

Nikhil confirmed the Arc redesign with small, replaceable provider connections.
Clerk stays now; neither migration timing nor a replacement provider is decided.
Keep dedicated Settings navigation/search, Back to Requests, clearer Personal and
Workspace groups, a searchable Members list with pending invitations alongside it,
and one Invite people action opening the form. Preserve existing permissions,
single-invitation behavior, auto-save and Clerk account/security/removal handoffs.
Use actual Arc source and Lane theme tokens; no new auth framework or features.

Canonical map: [Arc Settings and Members on Lane tokens](https://github.com/Nikhilsharma-lab/Lane/issues/320).
Native child decisions, linked in review order:

- [Review the Arc Settings frame and Profile composition](https://github.com/Nikhilsharma-lab/Lane/issues/321).
- [Review the Arc Members list and invitation flow](https://github.com/Nikhilsharma-lab/Lane/issues/322).
- [Agree the Settings implementation sequence and verification boundary](https://github.com/Nikhilsharma-lab/Lane/issues/323).

Charting only: no decisions resolved or product files changed. The first prototype
decision is open, unassigned and unblocked; claim it before work on resumption.
Existing Settings build tickets remain open, with their Billing/Metrics obligations
preserved and linked in the map. GitHub connector creation returned 403; repository
gh access successfully published the map, child issues and native dependencies.

## November 2 — Lane token ownership and hardcoded-value audit

Nikhil asked for every approved Polar role to apply globally, Lane naming and no
remaining hardcoded product styling. All Lane additions now use `--lane-*` in
theme.css; theme-bridge.css preserves Arc consumers through value-free aliases.
Standard tweakcn import/export slots retain their standard names and expose Lane
aliases. Runtime product code has no `--polar-*` or preview-palette dependency.
Original Polar capture and manifest remain frozen; current export and guide are
references/lane/theme-export.css and docs/design-system/lane-tokens.md.

Centralized opacity, stacking layers, icon stroke, text-relative dimensions,
Intake prose width/leading and filter animation dimensions. Replaced obsolete
green secondary brand/link/gradient states with the captured blue family. Expanded
design:check to catch static JS styles, arbitrary utility literals, palette
utilities, undefined references and JS stagger/blur drift. Mechanical layout,
responsive thresholds, SVG drawing and Arc animation geometry remain documented
exceptions; this is not a claim that source contains no numeric literals.

Verified: all 79 approved colour roles in light/dark, frozen source hashes,
59 design tests, Arc provenance and nine generated brand assets, 1,035 UI tests
across 97 files, changed-file ESLint, diff check and final production build.
Signed-in localhost:3230 resolves Lane tokens; Project menu and confirmation
Cancel/focus return passed without deletion. Shared-component fixture on 3229
renders the Conversation pane in both themes. Screenshots lane-token-app.png,
lane-token-pane-dark.png and lane-token-pane-light.png are in the November 2
visualization directory. Actual app database has no Requests under No Project;
populated conversation evidence is fixture data, not a backend journey.

Three approved-palette contrast warnings remain: destructive text 3.82:1 in both
themes and muted-on-muted dark 4.36:1. No colours were altered to conceal them.
Actual app runs in exec session 11372 with /private/tmp/lane-polar-app/.env.local;
do not reset its local database. No migrations, hosted changes, commit or deploy.

## November 2 — Project deletion from the left sidebar

Nikhil reported that Projects had no Delete action. Added a visible Arc actions
button and Delete Project to both the button menu and right-click menu. No Project
is a built-in filter and has no delete control. Uses PermanentActionConfirmation:
Cancel receives initial focus, Enter cancels, focus returns to the actions button,
repeat submits are blocked and failures stay in the dialog for retry. All new CSS
uses existing theme tokens. Admins/Members only; the server derives workspace and
role from Clerk and rejects Guests, Viewers, invalid IDs and mismatched workspaces.

Deletion locks the workspace-scoped Project and performs one transaction: move its
Requests to No Project, remove only its Project-scoped label keys/catalogue entries,
then delete the Project. Workspace labels, Request content and other workspaces
remain unchanged. Confirmation discloses label removal and permanence. Shared
catalogues retain deletion tombstones so stale reads/local additions cannot bring
the deleted Project or labels back. An active deleted Project filter becomes No
Project; the action revalidates the app layout. No schema changes or new routes.

Verified: 106 focused UI/action tests; one real local-database integration test
with isolated disposable fixtures (removed afterwards), covering preservation,
workspace isolation and repeated confirmation; ESLint, production build including
TypeScript, design/source/brand contracts and diff check. Existing palette contrast
warnings remain unchanged. Signed-in browser on localhost:3230 verified the visible
menu, confirmation, initial Cancel focus, keyboard cancellation/focus return and
keyboard reopening. Existing Test Project was not deleted. Screenshot:
project-delete-menu.png in the November 2 visualization directory. Rebuilt local
server now runs in exec session 1567 with the same scratch env/local DB; do not
reset that database. No hosted changes, commit, push or deployment.

## November 2 — Approved preview wired into the actual app

Nikhil approved wiring the reviewed result into the actual app. Requests and Inbox
already use the edited shared DataTable/RequestPeek/RequestDetailPane/CommentThread
components with real loaders, actions and role guards. Promoted every approved
Polar colour role into src/styles/theme.css: complete export through theme:paste,
then matching Lane additions in place. Original source OKLCH replaces browser Lab
serialization; no per-screen palette, preview attributes or fixture handlers enter
product code. Spacing, type, radii and motion retain the reviewed values. Regenerated
brand assets from the same theme. Added light/dark parity checks for all mapped roles
to design:check. Frozen capture remains in references/polar with a separate promotion
receipt. Updated DESIGN.md and theme/provenance docs to mark actual-app adoption.
Removed the fixture's extra palette stylesheet import and comparison switch: it now
uses the product stylesheet directly.

Verified: 93 focused Request/Inbox UI tests, 51 design tests, token/source/brand
contracts, ESLint, diff check and production build with TypeScript passed. Design
check still reports the approved palette's three contrast warnings (destructive
button text light/dark 3.82:1; muted text on muted dark 4.36:1); no palette values
were silently changed. Built actual app on localhost:3230, using a private scratch
env at /private/tmp/lane-polar-app/.env.local and the existing local database
lane_test_lane_27ba263223d9e723b14e. Its sign-in page renders #090909 canvas, #111
surface and Polar blue with no data-preview-palette attribute. Screenshot:
actual-app-polar-login.png in the November 2 visualization directory.

Signed-in backend verification remains pending: 99 existing lane-e2e Clerk users
were inspected read-only; the 15 with memberships have no organization matching the
local database. No users, organizations, memberships, database rows, migrations or
hosted data were changed. No sign-in submission, full E2E run, commit, push or deploy.
Port 3000 is the separate marketing site and was left alone. The actual built app
runs in exec session 60364; fixture remains on 3229. Do not reset the local database
while the app server is in use.

## November 2 — Tighter Request selection spacing

Removed the empty priority slot before Done Request codes and moved the existing
priority control after the title on other rows. Checkbox/code/status/title now
share consistent starting columns. Row gap uses --space-1; the shared --spacing
base matches Polar's captured Tailwind baseline. No visual literals added.
Documented spacing compatibility in polar-preview-colours.md. Browser measured
a 10px visible checkbox-to-code gap, with selection working; checking selection
cleared. Screenshot: request-row-spacing.png in the November 2 visualization.
20 existing row/keyboard tests, ESLint, design checks and production build passed.

## November 2 — Arc reference review, pane tabs and Polar token docs

Re-read page-header, timeline, comment-thread and licensed ai-side-panel sources.
Removed redundant section dividers in the preview, including the Journey/Activity
component's own top rule. The strip edge and actual Arc thread/composer boundaries
remain. Header navigation now uses Arc page-header's controlled Radix tabs;
Overview, Journey, Activity and Conversation show one panel. Hidden panels stay
mounted for drafts. Full-page order and the shared Journey loader are preserved.
Pane opening/replacement and tab changes are immediate. Timeline row padding and
marker offset now leave a visible vertical connector. Comment has an associated
label and password-manager ignore hints; posting logic is unchanged.

Added @radix-ui/react-tabs (the primitive used in the Arc reference), component
composition rules and a Polar token reference indexed from DESIGN.md. Frozen
capture evidence includes all 150 variables (106 Polar, 44 Tailwind), their source
comparison, the exact preview mapping and SHA-256 manifest. Product theme values
are unchanged. This capture covers the signed-in dark Metrics page, not all Polar
screens or a verified deployed commit.

Verified in the actual-component local fixture at its measured 1710x951 viewport:
light/dark Polar and Lane palettes; different-row replacement; same-row close;
Arrow/Home/End tab keys; Escape returning focus to the row; drafts retained across
tabs and Request changes; fixed header when Tab reaches Post comment; no page or
pane horizontal overflow. Checking draft cleared, nothing posted. No app console
errors observed (Grammarly extension errors are unrelated). Default viewport
settings and Polar dark restored; Conversation left open. Evidence in the November
2 visualization directory: request-pane-refined-dark.png, -light.png and -activity.png.

71 focused UI tests, typecheck, focused ESLint, 49 design contract tests, Arc source
hashes, brand checks and production build passed. The initial sandboxed build
stalled; the authorized unsandboxed rerun completed. E2E selectors were updated
for actual tabs but the database-backed suite was not run. Viewport override was
ignored (measured width stayed 1710), so this turn does not claim fresh narrow/phone
coverage. No authenticated posting, backend mutation or deployment was performed.

## November 2 — Actual Arc Conversation and alignment correction

Replaced the hand-styled conversation with the complete official Arc CommentThread
registry component in both full Request detail and the split preview. Documented
optional readOnly, composer and renderTimestamp extensions preserve Lane's
existing optimistic posting, per-Request drafts, recovery and Viewer permissions.
Unsupported thread mutations are hidden; static comments skip height observers
and arrival animation. The composer uses Arc's avatar, inline field and action
row. Comment and composer avatars share an inset. Corrected the header status
icon baseline, timeline text/time alignment and icon stroke weight. The filter
bar now stacks within a narrow list container instead of overlapping its count.

Verified in the local fixture at 1710x951 and 1024x600, light and dark: different
Requests replace the pane, same-row clicking closes it, drafts survive switching,
tabbing to Post comment keeps the pane top fixed, and the narrow layout has no
horizontal overflow. Checking draft cleared; nothing posted. Default viewport
and Polar dark restored. Screenshots: request-pane-arc-thread-dark.png and
request-pane-arc-thread-light.png in the November 2 visualization directory.

Typecheck, focused ESLint, 70 focused UI tests, 49 design contract tests, source
hashes and brand checks passed. Browser console returned no errors. These are
fixture/shared-component checks, not a signed-in local-database posting check,
full E2E run, production build or deployment.

## November 2 — Emil craft pass on the Request preview

Applied the relevant Emil review, foundations, typography, surfaces, colour,
forms, accessibility, polish, component, motion, performance and code-cleanup
principles to the existing Arc pane. Section links now have a persistent current
indicator and keyboard focus destination. Activity uses smaller markers/icons,
tighter spacing and no entrance reveal for existing history. The comment composer
has one input frame, a visible label in the pane, associated errors, platform key
caps and touch-sized type. Both chunk and data loading share a header-shaped
skeleton with Close in the normal strip position. Polar preview secondary text
now uses polar-400 in dark and gray-600 in light; the product palette is unchanged.

Browser evidence before the Mac locked: another Request replaces the pane; a
comment draft survives switching away and back; Activity/Conversation anchors
focus their headings and mark the selected section; activity icons are 14px and
the input is 80px; the 1024x600 layout has no horizontal overflow. A further
keyboard check reproduced an outer-frame scrolling bug that moved the header
upward when Tab reached Post comment. Changed the non-scrolling dock wrappers
from overflow:hidden to overflow:clip and added a short-window E2E assertion.
After manual unlock, the final browser recheck passed at 1024x600: header top
remained 164px before and after Tab focused Post comment, dock scrollTop stayed
zero, and there was no horizontal overflow. Rechecked different-row switching
and same-row close. Restored the default 1710x951 viewport and dark mode. Saved
request-pane-emil-light.png and request-pane-emil-dark.png in the November 2
visualization directory. No comment was posted; the checking draft was cleared.

Typecheck, focused ESLint, 95 focused UI tests (vitest.ui.config.ts, no database),
49 design contract tests, source hashes and brand checks pass. The E2E spec has
not been executed. No signed-in local-database check or deployment is claimed.

## November 2 — Request switching and Arc pane content

Fixed a reproduced pointer-focus/click race: native focus changed the active row
and the preview before click, so clicking a different Request then closed it.
Preview following now comes from explicit keyboard navigation; pointer selection
only toggles in the row click handler. Another row replaces content, the same row
closes it, and focusing/clicking another row's checkbox leaves the preview alone.
Added the different-row cases to the existing E2E spec (spec still unrun).

The real Request pane now uses a fixed page-header adaptation with section links,
the official Arc Timeline registry source for saved chronological activity, and
comment-thread article/composer layout adapted onto Lane's existing draft/posting
controller. Arc ai-side-panel supplies dock geometry only. Journey actions remain
in Journey; no AI, replies, reactions, resolve or backend operations were added.
Section navigation scrolls only the inner body and focuses its heading. Polar
colours remain fixture-only. Source provenance and hashes are in the Arc ledger.

Browser proof at port 3229: different-row switching, repeat-click close, checkbox
independence, draft restoration, Space/J/Escape, fixed header after Activity jump,
light/dark, 768/1024 desktop fit and restored full desktop with 208px sidebar.
Screenshots: `request-pane-rich-dark.png` and `request-pane-rich-light.png` in the
November 2 visualization directory. Typecheck, focused lint, 95 UI tests across
eight files and design/source/brand checks pass. An initial default Vitest command
stopped at its machine-identity lock before DB reset; the successful runs used
`vitest.ui.config.ts` (no database setup). No full build, signed-in local-DB walk,
end-to-end execution or deployment is claimed.

## November 2 — Polar preview palette and sidebar

The port 3229 fixture now composes the actual SidebarView/WorkspaceSidebar and
InboxBell, with the real PageStrip above Requests. The missing left navigation
was a fixture omission. Preview-only `polar-preview.css` maps the extracted
Polar tokens onto existing Lane colour roles; the product theme is unchanged.
The top bar switches Polar/Lane and dark/light, retaining the open Request.
Sidebar Requests/Inbox navigation works through the local router adapter.
Browser verified dark canvas #090909, panes #111111, divider #212121, a 208px
sidebar and non-overlapping list/detail; both themes fit without horizontal
overflow. Colours and fixture data are local only. Mapping and before/after
declarations: `pane/polar-mapping.json` in the November 2 visualization directory.

## November 2 — Request split pane and Polar colour reference (local)

User requested consistent row clicks, repeat-click close and an Inbox-style in-flow
detail pane. Code/title/blank row areas now toggle one pane; explicit property,
selection and menu controls retain their actions. Copy code stays in the menu and
detail strip. Requests splits list/detail 45/55 with independent scrolling and
the toolbar in the list column; Inbox uses the same dock and repeat-item toggle.
Arc ai-side-panel's inspected dock source informed the layout; existing Lane
Journey, Conversation, permissions, loaders and draft memory remain shared.

Local actual-component fixture at `http://127.0.0.1:3229/` passed pointer, keyboard,
draft-retention, non-overlap and responsive checks; Inbox's centering inheritance
was corrected and its pane bounds now equal the slot. TypeScript, changed-file
lint, 59 UI tests and design contracts pass. Full lint fails on 29 existing
backup-script require-import errors. Added E2E assertions are unrun. No signed-in
local-DB walk, production build or deployment is claimed. Prior handoff edits and
unrelated untracked files were preserved.

Polar's signed-in dark Metrics page yielded 150 colour variables: 106 resolve
through current public globals.css and 44 through its imported Tailwind 4.3.3
theme. All 150 match within one sRGB byte. Other routes, hidden states and light mode
were not inspected. Lane's palette was not changed. Full CSV/JSON/source/report
and pane screenshots: `/Users/nikhilsharma/.codex/visualizations/2026/11/02/01a19a52-3374-77f2-bd8c-5e59e18ec977/`.
Scope and evidence: `docs/superpowers/plans/2026-11-02-request-split-pane.md`.

## November 1 — Preview/app style parity checked

Port 3218 now uses the actual `NewRequestProvider` and its layout providers,
adaptive dialog, motion and loading hooks. Preview controls sit outside the modal.
All preview HTML uses the app's `lane`/`semantic` root flags; Metrics demo CSS is
scoped; Geist and Geist Mono files are local assets rather than mutable `.next`
paths. The mock library dialog was removed and its link opens the Metrics preview.
Compared signed-in production at 1055×918 and 390×844 in dark/light: 25 desktop
and 26 phone Request controls, dropdown surfaces, numeric/guardrail/pass-fail
fields and both Create metric steps match measured typography/layout. Desktop
empty Request bounds match exactly. Different sample names have different
intrinsic widths. Preview data/actions/background remain simulated. No product
source or deployment changed, no production records saved; production theme
restored to Dark. Evidence: `metrics/parity-audit.json` in the October 31
visualization directory; screenshot `/private/tmp/lane-preview-parity-fixed.png`.

## November 1 — Local preview toolbar spacing corrected

The metrics Vite preview on port 3218 omitted Tailwind utilities from Lane's source:
the Request properties row computed to `gap: normal`, while signed-in production
correctly computed to `8px`. Set `tailwind({base:repo})` in the preview's
`vite.config.mjs` under the October 31 visualization directory. Desktop and 390px
browser checks now show 8px gaps, including wrapped rows; light theme has no
horizontal overflow. Product source and production deployment are unchanged.

## November 1 — Request Goal clarity released

PR319 merged as `ca8e65db`; grouped Goal panel, simpler create-metric questions,
hidden native numeric steppers and custom pass/fail results are live at
`https://app.uselane.app`. Production `dpl_HYyhPfR9PhuNFVXcJtTCp8yeUGMM` and staging
`dpl_9aL7s2eN2Fc5mSHXPHG5LRG97p2v` match all 1,394 uploaded source files of reviewed
`cf3b1161`; its tree equals the merge. CI41319919786 passed.

Migration 0054 passed local tests, restored-backup rehearsals, then staging and
production apply. All 24 staging and 25 production table counts/content hashes
were unchanged. Backups and receipts: `backups/custom-pass-fail-2026-11-01/`.
Temporary production connection removed. Existing production-only waitlist/RLS
objects were preserved; the restore's only schema differences were reviewed PG
17.6→17.10 associative-expression formatting and the version comment.

Signed-in production: custom pass/fail choices and three questions, Create metric
examples and next-step questions inspected without saved records or AI calls.
Local actual-component browser checks cover keyboard, phone themes, numeric
validation and custom review/edit. Persistence/search/signed review are covered
by local integration tests. Release receipt and screenshots:
`/private/tmp/lane-goal-release/release.json`. No runtime errors in the checked
release window. Unrelated untracked files remain.

## November 1 — Guided Metrics approved

`codex/guided-metrics` replaces name/unit-only creation with a shared two-step guide
in Settings and the Request picker. Dashboard inputs and missing-source prompts
are removed; saved references and historical definitions remain. Decision and
scope: `docs/design-system/2026-11-01-guided-metrics.md`. Hosted verification is
recorded separately; this entry is not a deployment receipt.

## October 31 — Metrics clarity and sign-in polish

`codex/metrics-auth-polish` clarifies the optional dashboard link, removes the
editable calculation field while retaining saved notes, fixes wrapping metric
options and their library footer, and applies the Quiet treatment to Clerk
sign-in. Scope and local checks: `docs/design-system/2026-10-31-metrics-auth-polish.md`.
No schema, permissions, auth-flow or server-action changes. Hosted release
evidence follows separately; this entry does not claim deployment.

## October 31 — Quiet Metrics follow-up

`codex/quiet-metrics` applies the approved Quiet direction to the Metrics library, Add/Edit metric and inline metric creation. Picker options show name and unit. Pending metric saves hold their forms/composers open, including phone-sheet drags. Scope and local verification: `docs/design-system/2026-10-31-quiet-metrics.md`. Release follows separately; this entry does not claim hosted verification.

## October 31 — Quiet New Request approved for the app

The approved Quiet modal and dropdown pass is integrated onto `b6f7c20d`, the
current production source. It keeps main's Goal wording, loading/error components,
deferred reads and retained composer behavior. Decision and verification:
`docs/design-system/2026-10-31-new-request-quiet.md`.

Local checks: typecheck, full lint, design contracts, build and bundle budget;
52 safety tests, 1,016 UI tests and 2,918 app tests (one skipped). The signed-in
local app retained the draft across close/reopen and passed the picker focus
regressions. No real AI, upload or saved Request was submitted. Hosted deployment
evidence follows separately; this entry does not claim it is already released.

## Oct 30 — current main integration, draft retained by request

Nikhil chose **“Keep PR draft without new test resources.”** No isolated recovery
workspace, accounts, database, Storage reservation or browser harness is released.
#175/#176 acceptance remains incomplete; the original test resources and evidence
are preserved. PR177 stays draft and unmerged.

Current main `3c276998` is merged into the #167 integration source. Its server-drawn
Journey outline and deferred reviewer rows retain the shared Journey read owner,
form deferral, saved focus and date watcher. Its preview/Settings load-ahead and
stable router retain the navigation owner. Its pre-rendered New host keeps one
portal with #176's close/Leave registration. Release reads still use the shared
loader; the duplicate audience helper introduced by automatic merging is removed.
The Journey coordinator's method is named `reload` to retain main's broad lint ban
on direct router `.refresh()` calls without exempting its consumers.

DB-free checks: 1,039 UI/pure tests across 98 files, then 23 Journey integration/
first-render tests across three files after the method rename; TypeScript, full
ESLint, design checks and the masked production build pass. The unchanged proposed
bundle baseline passes at its existing 2,048-byte tolerance; this is not waiver
approval or a fresh-current-main comparison. The three initial navigation-consumer failures
were standalone fixtures missing main's real StableRouterProvider; adding that
provider preserves the behavioral assertions. Source delta review and current
build/bundle results belong to the merger report, not older c902 evidence.

The older private-service receipts remain scoped to c902. Main changes New's
pre-render/activation and the Intake Metrics activation boundary, so its actual
New/Leave host behavior on the merged source remains unverified. No new browser
acceptance, application database suite, current CI or bundle waiver is claimed.
Report: `/private/tmp/lane-spec-167-oct30-main-merge.md`.

## Oct 30 continuation — approval received; test workspace unavailable

The user approved the bounded local/staging tests on Oct 29. That approval
supersedes the pending-approval note below. Attempt 15 then saved the sole local
N normally, completed three private uploads (116 bytes total), retained/retried
the failed File without repeating Save, verified owner/Member downloads and
access refusals, and exercised mobile Edit Leave/current-file-only settlement.
Exactly five reservations were used. Actual reload reached names-only recovery;
final Retry cleanup/Dismiss and the remaining #175 move sequence are incomplete.
See `testing/intake-coordination.md` for the precise acceptance boundary.

On Oct 30 the exact original Clerk development organization returned 404 twice.
The same instance and all three original users still exist, but their memberships
now point to unrelated newer test organizations; one changed during inspection.
The reviewed cleanup relay stopped at identity preflight before any UI action.
Operations, objects and fixtures match their pre-attempt hashes byte-for-byte.
The owned supervisor, keeper, browser and relay were stopped; their groups are
absent, port 3100 is free, and canonical lock/guard files are absent. No manual
unlock, reset, provider mutation or production change occurred.

The original same-tab continuation is no longer executable after safe shutdown.
Preserve its failure and incomplete recovery; do not recreate browser state or
silently adopt another workspace. A separately approved isolated test environment
is needed for the remaining acceptance. Existing local fixtures and staging files
remain. PR #177 stays draft; all task worktrees are retained pending acceptance.

Integration source remains `07801ba8`; its CI 40726807580 was freshly confirmed green.
Recovered 27 missing tracked tmp files from that exact HEAD with exclusive writes;
all 1,302 surviving tracked files and the index were unchanged. Safe receipts and
selected screenshots: the durable `spec-167-evidence/oct30-identity-block/` folder
under `/Users/nikhilsharma/.codex/visualizations/2026/10/23/01a169ec-0c9f-7c53-b22d-b14541ab4859/`.

## Oct 28 continuation — CI passed, private browser check pending

Integration `335305d9` is pushed to draft PR177. CI40712705249 passed checks,
bundle and application tests (2,831 passed, one skipped; 255 files passed, two
skipped). Both final source-mapping review axes report zero findings. The c902
signed-in held-B Done → saved view → Inbox → real Undo replay passed; B returned
to In progress and D remained Done. Source is frozen; no main merge/deployment.

Private attempt14 executed one real AI review, but the runner could not parse
the HTTP200 Flight response and never delivered it to the browser. Its original
classification/token are unknown and unrecoverable through the supported helper
interfaces. Read-only reconciliation confirms three Requests, zero attachments,
Free Requests used three and no saved N. Preserve operation f66fc718 and its
response hash/failure; do not replay Save or reset fixtures. A synthetic installed
React encoder reproduces the helper's length-prefixed text parsing gap, without
proving the lost response's contents. Parser correction and exact historical
resolution were independently reviewed and applied only to the external runner
(patch602ee020, manifest5c71a42e). The original eight-entry ledger is unchanged;
the separate pinned resolution does not invent or deliver the lost result.
24 parser and17 resolution checks pass, including actual React rendering with
unrelated RSC imports/binary data. No product source changed.

Automatic approval review rejected the next runtime start before execution:
the earlier user approval excluded new Requests and did not cover the sole local
New, additional AI review and private staging Storage payload. Root requested
direct approval of that exact scope; dependent work must remain stopped until
the user answers. Attempt15 did not start, port3100 is free, the owned groups
stopped and the local database is retained. #175/#176 actual acceptance and
owned-worktree cleanup remain pending; PR177 stays draft. Safe rejection receipt:
`/private/tmp/lane-spec-167-local-browser-scratch/triage-resume-approval-rejection.json`.

## Oct 28 final source integration — acceptance still pending

`8371a5fb` merges reviewed combined candidate `c902f6c8`; `7cae8bd1` preserves
upstream `94e73312`'s exact Vercel cron configuration. Before these docs, the entire
tree equalled c902f6c8 plus that one file. All nine increment sources are now in
`codex/spec-167-integration`; accepted #168–#174 remain complete, while #175/#176
actual browser acceptance is pending. This supersedes older source-sequencing
notes, not their evidence limits. No main merge, deployment, push or cleanup.

Combined c902 source checks: focused111/7, full UI999/94, TypeScript/full ESLint,
design42 plus token/Arc67/brand9, and masked production build pass. Bootstrap52
and guarded application2827/one skipped belong to824d1bae before the client-only
Leave/navigation deltas. No DB reset for this exact source union. Fresh integration
route type generation, TypeScript, full ESLint and design42/contracts pass. Exact
source mapping and pending independent review mapping are in the external
`/private/tmp/lane-spec-167-source-integration.md` receipt. PR stays draft; CI and
signed-in/private Storage results are not inferred from source checks.

The inherited Inbox confirmed-read/failed-unread rollback red is retained and
deferred before first paying customer in DEFERRED.md. Main f638 has the same
read-state/list behavior. Fresh Inbox correctly omits the saved-read FYI after
context closure, leaving ordinary unread retry/mobile-read checks unverified;
no hidden state restoration or direct setup write was used. Full boundary and
durable safe evidence manifest: `testing/main-compatibility.md`.

Measured bundle proposal remains unchanged, not approved: original existing
Requests/detail +414/+514 fit; original inventory lacks three main-added routes.
Fresh f638 detail +2352 (304 over2048), committed f638 +2708 (660 over); other
routes fit. Proposed baseline passes +74/+154. Measurements are the c902 client
tree, preserved exactly here; upstream94 changes only Vercel configuration.
Written proposal: `design-system/page-quality.md`; no baseline/tolerance change.
Keep all task and unrelated worktrees until final acceptance/CI and safe cleanup.

## Oct 28 combined candidate for browser acceptance

Merge `bb189421` combines reviewed #176 `c7f14a5d` and navigation `fed612f3` with
both histories preserved. Both independent review axes reported zero outstanding
findings on those inputs. Only this handoff conflicted; both evidence sections
remain below. The entire tracked tree excluding this handoff equals c7f14a5d plus
the exact incoming navigation owner/test and main-compatibility documentation.
Integration remains `355e09e`; upstream `94e73312` Vercel/cron configuration remains
reserved for final integration. This source merge does not accept #175 or #176.

Fresh combined checks: 111 focused navigation/Intake UI tests across seven files,
full TypeScript and masked Node24 production build pass. The initial sandboxed
build stalled at compile and was explicitly stopped (130); its unchanged-command
authorized retry outside the sandbox passed (0). No source/dependency/env change,
DB reset or hosted action accompanied this merge. Previous full UI/application,
lint/design and isolated-browser checks retain their recorded input boundaries.
Combined signed-in held-action and private-file browser acceptance remains pending.

All 17 routes measured at tolerance 2,048. Unchanged proposal passes (+74 Requests,
+154 detail); original existing routes fit (+414/+514), but its three main-added
routes fail inventory. Fresh f638 detail +2,352 is 304 over; committed f638 detail
+2,708 is 660 over. Other routes fit both main comparisons. No baseline refresh or
waiver approval. Receipt: `/private/tmp/lane-spec-176-combined-merge.md`; fresh
measurements: `/private/tmp/lane-spec-176-combined-bundle-comparison.json`.

## #176 Oct28 reachable Leave source handoff

Product `a3c37a1f` makes existing New/Edit X/Escape reach the existing saved-upload
Leave confirmation. Confirmed Leave retires presentation, finishes only the current
file, preserves cleanup metadata, and retires New's saved generation without stale
completion feedback. Keep working/nested Escape, saving guards, AI cancellation
and ordinary hidden-File recovery remain intact. Arc primitive/motion unchanged.

Actual isolated New/Edit four-case red→green, plus two AI/hidden-File controls and
one saved Retry case pass; one focused nested-Escape red was fixed without delays.
Full UI996/94, TypeScript/repository lint/design/build pass. No DB reset for this
client change. Root's fresh824 bootstrap52/application2827 (one skipped) remains
separate and includes incoming main DB URL tests. Signed-in private-file acceptance
and independent reviews remain pending; no provider/runtime in the live local
browser checkout was changed by this implementation.

Inherited bundle proposal passes unchanged. Original existing routes +393 Requests,
+493 detail fit; its3 main-added routes fail inventory. Fresh f638 detail+2331
(283 over2048), committed f638 detail+2687 (639 over), all other routes fit. No
rebaseline/waiver approval. Evidence: `testing/intake-coordination.md`, external
`lane-spec-176-evidence.md`, and `lane-spec-176-leave-bundle-comparison.json`.

## #176 Oct28 review correction and compatibility merge

The P2 review correction is `1f69bdd0`: after the final failed file is removed,
Open Request now carries `open: true` through the owner's confirmed cleanup and
current presentation callback. Ordinary Skip remains unchanged. Production-owner
red/green covers the explicit navigation intent, a failed clear followed by retry,
one-shot completion and detach during cleanup; focused 51 tests pass. The actual
New host red at `a93d724b` is retained by the browser agent; candidate browser green
and independent delta review remain separate acceptance work.

Reviewed compatibility `e06982c6` is merged in `74141b42`. The only conflict was
this handoff; both histories remain below. The #175 helper and all five incoming
main `f638003c` database URL files are byte-identical to their reviewed sources.
Integration `355e09e` remains an ancestor and untouched. Main's subsequent
`94e73312` Vercel configuration change is reserved for root's final integration.

Checks on frozen `74141b42`: UI995/94, full TypeScript/repository lint/design and
production build pass. No application database reset was repeated; the incoming
DB URL tests remain for the final guarded integration suite. The inherited
17-route proposal passes unchanged. Original existing routes fit (+331 Requests,
+354 detail), while three main-added routes correctly fail the original inventory.
Detail is +2,192 versus fresh current-main f638 (144 over) and +2,548 versus its
committed baseline (500 over); all other routes fit 2,048. No new proposal or
budget approval. Prior original/3e6/f638 receipts are preserved separately.
Full boundary: `testing/intake-coordination.md` and external
`lane-spec-176-evidence.md` / `lane-spec-176-open-final-bundle-comparison.json`.

## #176 Intake coordination — isolated source ready for review

Based on exact integration `355e09e` then reviewed compatibility `a54dbf1` in
`codex/spec-167-176`. Root released independent local implementation because the
actual #169/#172 blockers are accepted; this does not accept #175/compatibility
browser work or merge integration. New/Edit use one stable production owner for
check/save/upload/recovery, with separate operation/presentation and scoped
record/draft ownership. Reservation persistence precedes PUT, failed cleanup stays
reachable, and stale forms cannot affect the current host. A mounted/hidden owner
retains its Files; a second form cannot mistake them for orphan metadata.

Initial source `ae026523` passed UI989/tsc/affected lint/design. Final source passes
UI992/94, full TypeScript/repository lint/design and production build. Application
2,811 passed/one skipped before the final client-only correction; the suite reset
only this checkout's guarded local target after bootstrap52. Exact pre/post-check
boundaries, actual-form candidate/browser and review work still pending:
`testing/intake-coordination.md` and external `lane-spec-176-evidence.md`.

Inherited 17-route proposal passes unchanged. Original existing routes fit (+332
Requests/+355 detail) but its old inventory lacks three main-added routes. Detail
is +2,193 versus fresh pinned main (145 over) and +2,549 versus committed main
(501 over); other routes fit. No new baseline or waiver approval. Original/fresh
receipts remain immutable; user main's later DB-URL-only change is root's separate
final reconciliation, not silently included in this pinned comparison.

## Oct 28 compatibility navigation correction

Isolated product `935d5475` on `codex/spec-167-main-reconcile`, based on `e06982c6`,
holds the old list URL mirror while a newer off-list route is pending. Late preview
cleanup cannot erase that route intent; explicit list choices and native history
still supersede it. Two production navigation reds are retained. Focused78/UI971,
full TypeScript/lint/design/build pass. The original signed-in held-Done failure
did not capture click/history order, so the source race is proven but its exact
historical ordering is inferred. Actual held-action replay and delta reviews are
pending; no expired Undo, lifecycle replay, DB reset or provider write occurred.

All17 routes and tolerance2048 remain. Inherited proposal passes (+20 bytes),
original existing Requests+360/detail+380 fit but its3 main-added routes fail;
fresh f638 detail+2218 (170 over), committedmain+2574 (526 over). No baseline refresh
or approval. Full evidence: `testing/main-compatibility.md` and external
`/private/tmp/lane-spec-167-navigation-diagnosis.md`. Integration355 and frozen176
are untouched; this branch is source preparation, not acceptance.

## #167 compatibility refresh — reviewed #175 helper and pinned main

The isolated compatibility branch now preserves reviewed #175 `3244d6c1` through
merge `f5718de9` and main `f638003c` through merge `6cbbe712`, starting at reviewed
compatibility candidate `a54dbf1f` (Standards 0 / Spec 0). The only conflict was this
handoff; both sections are retained below. The #175 helper matches its source
exactly, and all five incoming database URL files match pinned main exactly.
No schema, UI, provider, database or runtime operation accompanied this refresh.

Fresh Node 24 checks pass: full TypeScript, full ESLint, and design checks (42 tests,
theme contract, Arc source and brand assets). The new pure database URL tests remain
pending the required final guarded application suite: existing no-database configs
do not include them, and no config/global-setup bypass was introduced. Prior app,
UI and browser results below remain scoped to their recorded sources. Combined
browser acceptance, final broad checks/reviews and #175 acceptance remain pending;
integration `355e09e` is untouched. No hidden Undo, reset or Done replay is authorized.

The fresh-main bundle comparison below is against old pinned main `3e6de934`, not
current `f638003c`. Its immutable receipt and the original baseline are retained;
fresh `f638003c` comparison is still required before claiming current-main budget
compliance. The separate proposal is not main-merge approval. Refresh receipt:
`/private/tmp/lane-spec-167-reconcile-refresh.md`.

## #167 / main #195 compatibility — isolated review candidate

Prepared on `codex/spec-167-main-reconcile`, from through-#175 `f7ad5a9` and pinned
main `3e6de934`; integration `355e09e` is unchanged and already an ancestor. The
29 conflicts are resolved with explicit one-snapshot expiry/capability guards,
one-snapshot Impact/Journey loading, saved-view navigation ownership, Viewer bulk
availability and exact checkout guards for incoming database tests. Main migrations
0013–0053 and its new pre-migration fixtures are preserved.

Bootstrap 52 and application 2,787 (one skipped) remain valid; the subsequent changes
are client/docs/tests only. Final UI 968/92, focused 76, full tsc/lint/design and
production build pass. Initial compatibility review was Standards 0 / Spec 2 P2; both
consumer gaps are corrected in `97a7c17`. Reviewed #175 toast fix `6e1f197` is merged in
`b48b9e62`, retaining both Arc adaptation records. Eleven isolated zero-database
component cases pass: Inbox entry/preview/navigation suppress stale prompts while
keeping Undo, focus and native gestures; palette status keeps the saved-view title
and Save changes. Router/actions/remote preview content are controlled boundaries,
not signed-in saved-data acceptance. Final delta reviews and combined signed-in
acceptance remain pending. This is not #175 acceptance or #176 implementation.
Full boundary: `testing/main-compatibility.md`.

A separate measured 17-route baseline proposal retains tolerance 2,048. Original
existing routes are within (+340 Requests/+360 detail), but three main-added routes
correctly fail its old inventory. Detail grows 2,198 bytes versus fresh main
(150 over) and 2,554 versus main's committed baseline (506 over); other routes fit.
The proposed baseline passes; main-merge approval remains pending. Immutable
original and fresh-main receipts are retained for #176 and the full-PR comparison.

## #175 Oct26 browser helper correction — bulk toast title

Run11 saved LAN-19 Pickup/Done and LAN-16/17 bulk Done, then the test's
whole-toast anchored text selector failed on Arc's hidden `Success: ` prefix.
The retained screenshot and accessibility tree show both Undo actions visible.
The helper now matches the exact title descendant. No product source changed.
Full TypeScript and affected helper lint pass. An external actual Arc/controller
browser diagnostic proves old selector 0, corrected selector 1, both Undo actions
visible and the bulk Undo focusable; no database/provider calls or page errors.

All 23 hosted operation receipts are preserved. LAN-16/17/18/19 remain Done;
no Release or Undo followed this failure. The owned browser/runtime are stopped,
the pause latch is set, and retained in-memory Undo owners were lost with context
closure. Acceptance is incomplete; no hidden Undo, reset or Done replay is allowed.
Evidence: `/private/tmp/lane-spec-175-browser-evidence.md` and
`/private/tmp/lane-spec-175-bulk-toast-diagnostic/receipt.json`.

## #175 Oct26 browser correction — restore a toast during its exit

Actual-component real-timer evidence reproduced Not yet restoring the same Done
operation during the toast exit: its reused timer was exhausted and its retained
element stayed inert. The correction observes the existing queue sequence when
resetting/restarting the timer, and reapplies current hidden/inert state on presence.
ID/action ownership, duration, pause behavior, motion and public APIs are unchanged.
Official Arc source was read; only the installed local source hash is updated.

The existing Mark Done browser helper now requires a trusted Not yet activation
while the original toast is connected and inert, then reacquires the unique visible,
non-inert, focusable Undo before the ordinary one-shot action. A missed exit interval
fails this regression; it cannot silently pass as fully expired restoration. The
fresh-account suite is authored, not run under current account quota. External
zero-DB actual-component before/during/after expiry and phone reduced-motion exit
cases pass; UI688, full tsc/lint/design and production build pass. Retained-workspace
acceptance remains paused for this clean source and independent reviews.

Exact evidence: `/private/tmp/lane-spec-175-browser-evidence.md` and
`/private/tmp/lane-spec-175-toast-diagnostic/fixed-four-cases-receipt.json`.
Original bundle still fails: Requests +2354, detail +2855, Impact/Intake +2091,
Settings +2089 bytes; each is +24 from the history fix. Existing proposed baseline
passes unchanged. No new budget approval or original compliance is claimed.

## #175 Oct26 browser correction — idempotent history restoration

Actual zero-write browser run7 reproduced a return-focus update loop on cd0430f:
plain Back focused the row without warnings; Back with the real Keyboard shortcuts
modal open emitted three maximum-depth warnings while the already-visible row's
focus was rejected by the modal. The existing restoreRequest allocated a fresh
view on each effect attempt, recreating its own callback dependency before the
pending focus frame settled. It now returns the previous view when the page/group
already matches, and otherwise updates only the necessary page/group. Existing
20-frame retry, effect dependencies, history marker and modal ownership stay intact.

Source checks: focused84 navigation/list-view/moves/grid tests, UI688, full tsc/lint,
design and production build pass. Actual browser green/durable regression merge
remain separate; no new database reset or hosted writes by the implementer.
Evidence: `/private/tmp/lane-spec-175-evidence.md`; diagnosis and retained actual
red: `/private/tmp/lane-spec-175-history-diagnosis.md`.

Current original bundle: Requests +2330 (282 over2048), detail +2831 (783 over),
Impact/Intake +2067 (19 over), Settings +2065 (17 over). Requests grows68 bytes
from the preview correction; other routes unchanged. Existing175 proposed baseline
passes unchanged; no additional refresh/approval or original compliance claimed.
Exact receipt: `/private/tmp/lane-spec-175-history-bundle-bytes.json`.

## #175 Oct26 review correction — preview lifetime, acceptance pending

Spec review found that local preview replacement/closure did not invalidate shared
navigation. DataTable now reports its committed preview identity before paint;
the navigation owner ignores unchanged identity and invalidates changed/closed
preview presentation, including deferred focus. Submitted writes still settle and
retained explicit Undo still works. No move-hook unmount cancellation, Arc timing
change or server/data change. The existing main application result remains valid;
no new database reset was run for this client binding.

Behavioral red: with the production preview seam bound but invalidation omitted,
both replacement and closure wrongly opened Is it live. Restored fix passes
focused99, UI688, full tsc/lint/design and production build. The actual DataTable
effect and held preview response cases remain the browser acceptance boundary.
Evidence: `/private/tmp/lane-spec-175-evidence.md` and `preview-*` logs there.

Current original cumulative bundle: Requests +2262 (214 over2048), detail +2831
(783 over), Impact/Intake +2067 (19 over), Settings +2065 (17 over). Existing #175
proposed baseline passes without another refresh (+46 Requests/+27 other workspace
routes); this is not original compliance or approval. Exact current receipt:
`/private/tmp/lane-spec-175-preview-bundle-bytes.json`. Preserve original comparison
through #176; main-merge approval remains pending. Source handoff for delta reviews
and browser only; no hosted action, integration edit, push or deployment.

## #175 implemented — independent review and browser acceptance pending

Isolated branch `codex/spec-167-175` starts from accepted integration `355e09e`.
Single and bulk lifecycle coordination now lives in `createRequestMoves` with real
single/batch adapters. Selection retains its IDs/bar/focus. One advisory pickup
confirmation precedes one batch action; partial results retain successful moves
and failed/unready reasons. Bulk Undo has its own consumed operation, targets only
successful Done IDs, preserves partial reversals and never replaces single Undo.

Each invocation captures #172 navigation before confirmation. Selection also keeps
its operation/scope identity. Before submission, abandonment sends no patch/write;
after submission, shared settlement/session recovery/refresh always completes while
stale view presentation and focus are suppressed. Existing own toasts finish in
place; dismissed stale toasts do not reappear. Detail's former split confirmation
now goes through the shared move, preserving pending-label timing and its immediate
recoverable-action lock. The obsolete public confirmation bypass is removed.

Verification: non-resetting bootstrap 52; guarded application 1,951 passed/one
skipped on `lane_test_lane_spec_175_edbe4e377edcdd471d98`; final focused 95 and UI684;
full TypeScript, ESLint, design and production build pass. Main application testing
predates the final client-only detail confirmation binding; focused/UI/static cover
it. No server/data changes or repeat reset. Browser helper merge, actual retained
fixture acceptance and independent Standards/Spec review remain separate gates.

**Proposed #175 bundle refresh, pending main-merge approval:** original cumulative
Requests +2,216 bytes (168 over 2,048), detail +2,804 (756 over); Impact/Intake+2,040,
Settings+2,038 remain within. The inherited proposal passes (+143 Requests/+780
detail) but is not original compliance. No tolerance increase or byte-golf; retain
the original #167 comparison through #176. Details: `docs/testing/request-moves.md`
and `/private/tmp/lane-spec-175-evidence.md`. No hosted writes by the implementer,
integration edit, main merge, push or deployment.

## #174 reviewed and integrated — seven of nine complete; #175 next

Ticket [#174](https://github.com/Nikhilsharma-lab/Lane/issues/174) is merged at
`7a7919c` on `codex/spec-167-integration` in `/private/tmp/lane-spec-167`.
Before this handoff edit, its tree exactly matched reviewed source
`65d5e5bfd899040d22300635d6a052b44eae0211`. Final Standards and Spec reviews have
zero remaining findings. Toast and palette consume one eligible Undo operation;
older restoration preserves the latest pointer, failed/skipped Undo terminates
accurately, and late Release completion affects only its initiating operation.
The existing Journey refresh now observes saved status as well as revision.

Recorded local checks: bootstrap 52; guarded application 1,925 passed/one skipped
before the final client-only corrections; final focused Journey/Undo 72 and full
UI 663. Full typecheck/lint/design and production build passed; merged helper
typecheck/lint also passed. No tests or runtime were rerun for this merge/handoff.
Source evidence: `/private/tmp/lane-spec-174-evidence.md`.

Actual-browser acceptance is complete across retained runs, not a relabelled
single green run: run5 native hidden-tab pause; run6 Release failure/restored Undo,
old Release/newer prompt, and all four 1440/390 light/dark surfaces; run7 saved
Pickup/Done Journey reconciliation at unchanged revision without reload; run8
direct Undo transport failure/no reoffer. The final two cases ran on `65d5e5b`.
Native real-time pauses, keyboard, expiry/dismiss/swipe, same-toast loading/result
and early Undo are covered. Exact matrix and visual limits:
`/private/tmp/lane-spec-174-acceptance/acceptance-matrix.md`. Previous failed runs,
including the actual stale Journey, remain evidence. Transition screenshots and
functional acceptance are not a whole-app visual all-clear.

Final exact original-team/profile/inventory check passed with pending[]. External
membership contention was resolved through unchanged exact checks, repeated before
every lifecycle intent; no guard relaxation or ownership adoption. All 26 Requests,
three Projects and two custom Labels remain. Authorized LAN6–15 retain saved Done;
LAN14 has Release/UI Measuring, the other nine have no Release. Other 16 Requests
and catalogues are unchanged. Future fixture authority starts with
`/private/tmp/lane-spec-174-acceptance/final-retained-state.json` and its canonical
operation manifest, then fresh exact checks. No new accounts/entries, Clerk authority
changes, direct database writes/deletion, production operation or deployment.
This is local-app Chromium against pinned staging services, not deployed-staging
or production acceptance; standard fresh-user provisioning remains unrun under quota.

Original cumulative bundle still fails Requests at +2,073 bytes (25 above 2,048);
Impact/Intake +2,042, Settings +2,040 and detail +2,027 remain within it. The measured
baseline refresh is a proposal pending Nikhil's main-merge approval; this integration
merge does not approve the waiver. Preserve original comparison through #175–#176.
Tickets #168–#174 are integrated; #175 is next, then #176 and final review. PR remains
draft. Preserve all implementer and unrelated worktrees until all nine are complete.

## #174 Journey reconciliation correction — browser replay pending

Actual-app run6 on `5749d4c` passed the four theme/size surfaces and the older
Release/newer prompt case; the native hidden-document run5 receipt remains valid.
LAN10 then correctly reported a skipped Undo with no server submission, but the
Journey stayed Open while the saved row and property panel were Done. Saved
pickup/Done left agreement revision at zero. The Timeline observed only revision;
this omission also exists before #170. Its refresh effect now observes saved
`request.status`, passed directly from the detail loader, through the same
form-safe/newest-response coordinator. No polling, overlay inference or remount.

Focused Journey/Undo 72 tests, full UI 663, full typecheck/lint/design pass.
Run6 is the retained actual-app failing regression. Root controls the fresh
guarded replay and exact Journey-read transport evidence; no rendered-green claim
is made from these source checks. Production build passed after a sandboxed compile
stalled and was stopped. Current proposed-baseline check passes; original cumulative
comparison remains Requests +2,073 bytes (25 over), detail now +2,027 (3 more), all
other routes unchanged. No further baseline refresh; the existing proposal still
awaits approval by main merge. Independent delta review and browser replay remain
pending. No database reset or hosted mutation by the product implementer.
Evidence: `/private/tmp/lane-spec-174-evidence.md`.

## #174 review fixes implemented — final review and browser acceptance pending

Product source `e7f296118fcbd7ec68e7a0ce7a7d50d42a144018` includes the independent
Spec review's skipped-Undo correction: a failed pending Release cannot leave
Undoing indefinitely. No Undo action is submitted; its consumed operation receives
terminal failure feedback and one saved-state refresh. A failed original Done
keeps its own error. Additional actual-prompt regressions bind late Release
completion and other callbacks to their initiating operation, so Escape or a newer
prompt cannot redirect completion or end the newer Undo.

Final focused 49 and full UI 663 tests, full typecheck/lint/design and production
build pass. Application 1,925 passed/one skipped and bootstrap 52 are the earlier
server-unchanged boundary. Browser helper `a1dd479` is merged; actual-app acceptance
and final independent delta review remain pending. No production or deployment.

**Separate #174 bundle proposal, pending Nikhil's approval by merging.** The review
fixes measure Requests +2,073 bytes, 25 above the original 2,048-byte limit. Impact
and Intake +2,042, Settings +2,040 and detail +2,024 remain within it. The initial
#174 +2,018 measurement and withdrawal of #173's proposal remain historical below.
This new generated refresh uses the same final build with unchanged tolerance;
its passing check is not original-budget compliance or approval. Keep the original
baseline for cumulative comparison through #176. Details:
`docs/testing/mark-done-undo.md`, `/private/tmp/lane-spec-174-evidence.md` and
`/private/tmp/lane-spec-174-final-review-bundle-bytes.json`.

## #174 initial implementation — historical pre-review checkpoint

Source `b8b79757e9ae2b1e877056e45fb4744f848da8ce` in `/private/tmp/lane-spec-174`
uses the actual Arc toast ID/action state and one consumed operation for toast and
palette Undo. Not yet retains the same operation/lifetime without displacing a
newer palette operation; terminal failure or saved Release cannot rearm it. A Done
skipped after an earlier failed write now ends Undo and replaces premature success
feedback. Arc timing, gestures, pause behavior and bulk Undo remain unchanged.

Bootstrap 52, guarded local application 1,925 passed/one skipped, final UI 657 and
focused 43, full typecheck/lint/design and final production build passed. The app
suite predates only the final client skipped-Done correction; full UI covers it.
Actual-app browser acceptance and independent reviews are pending. No deployment
or hosted service mutation was performed by the implementer.

**#173's proposed bundle waiver is withdrawn.** Removing old DOM/count/timer
choreography naturally brings the cumulative #167 build within the original
2,048-byte budget: Impact/Intake +2,018, Settings +2,016, Requests +1,986, detail +1,930.
The original baseline is restored unchanged; same-build check passes with 30 bytes
maximum headroom. Historical #173 failures/proposal remain recorded, not pending
approval. Continue comparing #175/#176 cumulatively against this original baseline.
Evidence: `/private/tmp/lane-spec-174-evidence.md` and
`/private/tmp/lane-spec-174-original-bundle-bytes.json`. Six of nine increments are
integrated; #174 is not complete until its browser/review/merge boundary passes.

## #173 reviewed and integrated — six of nine complete; #174 next

Ticket [#173](https://github.com/Nikhilsharma-lab/Lane/issues/173) is merged at
`fe9ccbf` on `codex/spec-167-integration` in `/private/tmp/lane-spec-167`.
The merge tree exactly matches reviewed implementation `fb9b554`. Standards and
Spec reviews have zero remaining findings in this increment. Both real catalogue
adapters now reject stale reads and callbacks, retain confirmed additions until
current acknowledgement, preserve usable data on error, and isolate workspace
lifetimes. Project ordering, Label scope/permissions and action recovery remain.

Verification: bootstrap 52, guarded local application 1,914 passed/one skipped,
final UI 646, typecheck, lint, design and production build passed. At the #173 checkpoint the original
cumulative bundle budget failed: Requests +2,051 bytes (3 above 2,048), and
Impact/Intake/Settings +2,120 (72 above). The generated baseline and written waiver
were a **proposal** (now withdrawn by #174 above), with unchanged 2,048-byte tolerance and original measurements
retained through #176. Passing against that proposed baseline does not establish
original-budget compliance. The isolated
integration merge was not waiver approval or release authorization.

Actual local-app run4 passed all six tests with zero retries: exact-team setup,
normal Project/workspace Label/Project Label creation, real pre-dispatch failure
and explicit UI retry, and scope/keyboard/draft checks at 1440/390 in both themes.
Catalogue reload/error/Retry remains actual-production-adapter evidence: the
retained admin/member UI has no permitted trigger. Standard fresh-user browser
provisioning remains unrun under Clerk quota. Receipts are
`/private/tmp/lane-spec-173-evidence.md` and `lane-spec-173-browser-evidence.md`.

Settled mobile inspection found existing Label-picker clipping and weak checked
mark contrast. Baseline run7 at accepted `9bb6171` reproduces the same 198/274px
inner geometry and 76px keyboard-focus scroll, plus white/near-white checked
strokes in light mode. These predate #173; they are tracked in `DEFERRED.md` as a
pre-launch follow-up. Functional acceptance is not a visual-all-clear claim.

The exact staging fixtures now retain 26 Requests, three Projects and two custom
Labels; no pending creation remains. No Request saves/AI calls, direct hosted DB
writes, Clerk account/tenancy changes, schema, dependencies or deployment occurred.
This is local-app Chromium proof against pinned staging services, not deployed
staging or production acceptance. The separate Claude runtime was untouched.
Tickets #168–#173 are integrated; continue with #174, then #175–#176. PR remains draft.

## #173 implemented — historical pre-review checkpoint

Superseded by the reviewed #173 and #174 budget receipts above.

The Project and Label providers now share a small in-process catalogue owner.
Only the latest read in the active subscription lifetime publishes data, permission
metadata, loading or errors. Confirmed creations survive missing-ID reads until
current server acknowledgement retires protection; the server record then wins.
Workspace-keyed providers and final-unsubscribe cleanup invalidate pending reads
and captured add/reload callbacks, including cleanup/setup replay. Domain ordering,
Label scope/permissions, server authorization and explicit #169 action recovery stay
in the existing adapters. Contract: `docs/testing/workspace-catalogues.md`.

Actual-adapter regressions were observed red before each behavior correction.
Final UI: 646 tests across 62 files; guarded application suite: 1,914 passed/one
skipped; bootstrap: 52. Typecheck, full lint, design checks and production build
passed. The application suite predates the final client-only subscription
consolidation; the complete UI suite covers that final implementation.

The unchanged cumulative client budget currently fails: Requests is +2,051 bytes
(3 above 2,048); Impact, Intake and both Settings routes are +2,120 bytes
(72 above). Request detail is +1,977 bytes and passes. Exact Node 24 measurements
and all earlier failed checks are in `/private/tmp/lane-spec-173-evidence.md`.
A separate generated baseline refresh and written **proposed** waiver now retain
those original measurements for review, pending Nikhil's approval by merging.
The check passes against the proposed baseline, whose tolerance remains 2,048.
It does not pass the original cumulative budget. The original baseline is retained
for full-PR comparison through #176; this is not an approved release waiver.
See the exact proposal in `docs/testing/workspace-catalogues.md` and the page-quality
ledger. Product source remains `fbe0185`; this refresh does not rebuild or alter it.

Browser helper commit `4961451` covers real pre-dispatch creation failure, explicit
UI retry and three minimum catalogue entries, scope and keyboard checks on four
surfaces. Actual-app execution and independent review are pending. The authorized
admin/member team has no permitted route to catalogue reload errors; that contract
is covered through the real production adapters rather than private-state injection.
No new Requests, AI calls, product routes, tables or dependencies are introduced.
Tickets #168–#172 remain integrated; #173 is not yet complete.

## #172 reviewed and integrated — five of nine complete; #173 next

Ticket [#172](https://github.com/Nikhilsharma-lab/Lane/issues/172) is merged at
`4cf06a3` on `codex/spec-167-integration` in `/private/tmp/lane-spec-167`.
Its tree exactly matches reviewed implementation `ad6cb30`; final Standards and
Spec reviews have no remaining findings. Sidebar, search and palette share
Requests context, pagination, routing and arrival-focus ownership. Newer choices
survive late list arrival; Back restores the Request row; late Project creation
retains saved data without stealing newer focus. Existing native gestures,
history and pending-action URL holds remain. Contract: `docs/testing/request-navigation.md`.

Local verification: bootstrap 52; application 1,870 passed/one skipped; final UI
606; typecheck, lint, design 42 plus Arc/brand, production build and bundle checks
passed. The largest bundle growth is 1.9 KB within the unchanged 2 KB budget.
Later helper-only corrections passed typecheck/lint without changing product code.
Receipts: `/private/tmp/lane-spec-172-evidence.md` and
`/private/tmp/lane-spec-172-browser-evidence.md`.

Browser acceptance covers 1440/390 in light/dark across retained runs: keyboard
sidebar/palette reselection, preserved controls, row/J/K/detail/search focus,
Back/Forward, real native modified clicks, newer Project selection and delayed
server-search supersession. Final run9 passed all four tests (setup, both mobile
themes and actual priority-save URL hold) with zero retries. Earlier runs establish
desktop and successful/failed Project-create focus behavior. The complete matrix
and original failed runs remain recorded; none of those failed runs is relabelled
as green. The priority check saved one normal app change on a retained fixture.

This is local-app Chromium proof against the exact reverified staging team,
not deployed staging, production or every-OS acceptance. All 26 Requests and two
Projects are retained for later checks. No new Clerk accounts, ownership adoption,
direct database writes, schema, dependencies, product routes or deployment.
The standard fresh-provisioning suite's Clerk quota limitation remains separate.
Tickets #168–#172 are now integrated; continue with #173, then #174–#176.
The full #167 PR remains a draft until all nine increments and final review pass.

## #172 late list arrival correction — browser remainder pending

Actual keyboard search of a Project followed by immediate sidebar No Project
selection changed the selected sidebar item during loading, but the late list
URL mirror then restored the older Project. The browser trace recorded the URL
changing to No Project and back before the old Project list settled. The shared
navigation boundary now protects the explicit list choice until the router query
and address bar both acknowledge it. Native history clears that ownership; opening
Search cancels delayed focus while retaining the choice. The existing URL writer
and pending-action hold remain.

The production-seam regression first failed by adopting the old Project; the
focused actual-app regression passed after the correction. Full UI 606, typecheck,
lint, design, production build and bundle checks pass (largest growth 1.9 KB,
within the unchanged 2 KB budget). Remaining four-surface browser acceptance
is still pending. See external
`/private/tmp/lane-spec-172-evidence.md` for exact receipts.

## #172 browser Back correction — remaining navigation acceptance pending

The actual app passed successful Project-create focus, both transport-failure
focus/cancel cases, and current-Project reselection. Back after row Enter and J/K
restored the correct list page but left focus on body. Native-event tracing showed
Next restoring the route and removing detail's late popstate listener before it
could record the return row. A capture-phase experiment did not fix this and was
discarded. The current detail now registers its existing return-marker callback
with the workspace's earlier shared history listener; identity-checked cleanup
protects a newer detail registration. The row-focus algorithm/storage are unchanged.

The same actual-app trace now records marker write, list consumption, row focus and
marker removal, with focus retained after settling. UI603, typecheck/lint,
design checks, production build and bundle pass; remaining uninstrumented
four-surface navigation checks are pending. Exact receipts and rejected-experiment evidence:
`/private/tmp/lane-spec-172-back-focus-diagnosis.md` and the main external evidence.
All26 Request fixtures already exist; no further fixture creation is authorized.

## #172 review correction — browser recheck pending

Initial review of `9c56494` found zero Standards findings and one Spec P2,
confirmed in the actual app: a held successful Project creation preserved newer
Search/URL and saved catalogue data but restored New Project focus. The existing
Arc Composer now invalidates async success/error and open-frame focus when another
control takes focus, history changes or it unmounts. Ordinary completion/cancel
focus remains; disabled-submit body focus does not revoke ownership. Official Arc
source/API was re-read and the existing local adaptation/hash documented; no props,
copy, layout or motion changed.

Fresh UI 601, typecheck, lint, design 42 plus Arc/brand and production build passed.
Bundle and final browser-helper static receipts are in the external evidence file.
Browser helper `305568e` adds actual transport-abort failure/cancel coverage without
saving another record. The successful-create recheck is authorized to create one
additional normal-UI Project; exact receipts are retained and the original Project
remains for navigation. Browser acceptance and final delta review are pending.

## #172 ready for review — browser acceptance pending

Ticket [#172](https://github.com/Nikhilsharma-lab/Lane/issues/172) is implemented in
`/private/tmp/lane-spec-172`, branch `codex/spec-167-172`, based on integration
`8726760`. One workspace-owned navigation boundary now handles sidebar, palette,
search and Project context-menu navigation. Current-Project reselection resets
only pagination; native links, URL pending-write hold, list context and J/K
replacement history are retained. Shared generation and Request-targeted arrival
reject stale search, navigation and focus work. Project creation keeps the committed
catalogue item while suppressing superseded navigation. Contract:
`docs/testing/request-navigation.md`.

Verification so far: no-reset bootstrap 52; meaningful page-3/page-0 regression
red then green; production navigation/provider and affected tests 64; application
1,870 passed/one skipped; UI 601; typecheck, full lint, design 42 plus Arc/brand,
production build and bundle passed. Detailed receipts are recorded in
`/private/tmp/lane-spec-172-evidence.md`. Browser authoring tip `35fbc42` is merged;
actual-app acceptance is pending. It uses the exact previously verified staging
team, normal signed-in UI and unchanged ownership guards. No deployment or
production verification is claimed. The parent agent owns review and integration;
#167 is still in progress.

## #171 reviewed and integrated — #172 next

Ticket [#171](https://github.com/Nikhilsharma-lab/Lane/issues/171) is merged at
`01bb743` on `codex/spec-167-integration` in `/private/tmp/lane-spec-167`.
The merge tree exactly matches reviewed implementation `5d12b2b`; final Standards
and Spec delta reviews have no remaining findings. Impact now derives its dashboard,
permitted teammates and selected Request list from one visible Request read and one
clock. Visibility, name/error handling, periods and pure calculations are preserved.
The existing shared authenticated-app error boundary now uses Next's `retry` to
refetch server content; this fixes Try again after a failed load for all pages under
that boundary. Contract: `docs/testing/impact-loading.md`.

Verification receipts: `/private/tmp/lane-spec-171-evidence.md` records bootstrap 52,
application 1,849 passed/one skipped, UI 568, corrected focused Impact 113, typecheck,
lint, design 42 plus Arc/brand, production build and bundle checks. The callback
repair separately passed the affected 17 frame tests and static/design/build checks.
Browser evidence: `/private/tmp/lane-spec-171-browser-evidence.md`, with safe results
and exact recipes preserved in `/private/tmp/lane-spec-171-acceptance/run1/` and
`run2/`. Run1 passed setup and all eight normal/empty/selected-person cases at
1440/390 in light/dark, including keyboard navigation and filters, then exposed
the real DB transport/Retry failure. After the callback repair, run2 passed both
setup and recovery with zero retries: keyboard Try again fetched an actual complete
200 RSC response and restored the five selected Requests. Run1's failure remains
recorded; no claim is made that its entire run or the standard provisioning suite passed.

These are local-app checks against exact verified staging fixtures, using normal
sign-in/UI, retained history and unchanged fixture-ownership guards. No deployment,
production verification, provider/data mutation, new schema, dependency or product
route. Query reduction is not a latency claim; separate Impact acceptance #160
remains open. Continue with #172; the full #167 spec remains in progress.

## #171 ready for review — browser acceptance pending

Ticket [#171](https://github.com/Nikhilsharma-lab/Lane/issues/171) is implemented on
`codex/spec-167-171` in `/private/tmp/lane-spec-171`, based on reviewed integration
`c8f4b0f`. The existing Impact page now obtains dashboard, permitted teammates and
an optional selected person's Request list from one visible Request read and one
captured clock. Names load only when needed; invalid selections are ignored and
guests have no teammate view. Query failures still reach the existing page error
boundary. Pure calculations and rendering are unchanged. Contract and tests:
`docs/testing/impact-loading.md`.

Local checks passed with Node 24: bootstrap 52; focused Impact 112; application
1,849 passed and one skipped; UI 568; typecheck, lint, design 42 plus Arc/brand,
production build and bundle. The actual-page regression failed on three Request
reads before the fix; the midnight regression failed on inconsistent due words.
Both now pass. Evidence: `/private/tmp/lane-spec-171-evidence.md`.

Initial independent Spec review has no findings; the Standards test-coupling
finding is corrected in `fa3dbf9`. Actual-page normal, empty and selected-person
checks passed on all four surfaces. A real local DB transport fault then exposed
an existing shared error-boundary defect: Next's `reset` does not refetch server
content, so Try again stayed on the error screen after service recovery. The button
now uses the installed Next `retry` callback, affecting all pages under the shared
(app) boundary. Its focused browser recovery recheck and delta review are pending.
The browser agent owns that verification against the exact already verified
staging team, using normal sign-in/app UI and retained history; the external socket
fault changes no provider or data state. No production verification, deployment, schema, dependency or
product-route change. Query reduction is not a latency claim; #160 remains separate,
and #167 is ongoing.

## #170 reviewed and integrated — scoped browser acceptance passed

Ticket [#170](https://github.com/Nikhilsharma-lab/Lane/issues/170) is merged at
`2d052a5` on `codex/spec-167-integration` in `/private/tmp/lane-spec-167`.
The merge tree exactly matches reviewed implementation `b5855d1`; Standards and
Spec reviews have no actionable findings.
The timeline now loads one shared Request/viewer/roster/names/clock projection and
uses one refresh lifetime for revision, retry, save, focus and UTC-midnight reads.
Open forms retain drafts, stale responses cannot replace newer views, and saved
focus survives revision revalidation. Standalone Release avoids Outcome queries;
writes still recheck permissions/revisions. Details: `docs/testing/request-journey.md`.

Local verification: bootstrap 52; application 1,833 passed and one skipped;
UI 568; typecheck, lint, design 42 plus Arc/brand, production build and bundle
checks passed with Node 24. Evidence: `/private/tmp/lane-spec-170-evidence.md`.
Scoped actual-app acceptance passed at 1440/390 in light/dark: Release and Outcome
forms preserve draft/focus on window return; keyboard save restores heading focus;
saved facts survive reload; no horizontal overflow. The actual held two-tab response
is rejected while editing. A real transport failure preserves saved facts, and
keyboard Retry succeeds. The controlled timer fires once and defers while editing;
it does not prove actual server UTC rollover, covered by controlled-server-clock tests.

Browser receipt: `/private/tmp/lane-spec-170-owned-browser-evidence.md`; exact logs
and results: `/private/tmp/lane-spec-170-acceptance/run2/` and `run3/`.
Run2 completed desktop light/race/timer before a later temporary clock-harness
failure; fresh-context run3 passed all four tests (setup and remaining surfaces).
The original legacy suite did not pass: Intake showed session-ended copy, then
Clerk provisioning hit the development quota. The historical missing-user cause
is unproven; scoped acceptance completes the changed flows without claiming that
whole suite passed. Exact verified fixture reuse used normal sign-in/app actions,
retained all history, and preserved ownership guards. This is local app code using
pinned staging fixtures, not deployed staging or production proof. No deployment,
authentication-policy, schema, dependency or product-route change. #167 is ongoing.

## #169 reviewed and integrated — #170 next

Ticket [#169](https://github.com/Nikhilsharma-lab/Lane/issues/169) is merged at
`5771c29` on `codex/spec-167-integration` in `/private/tmp/lane-spec-167`.
The merge tree exactly matches reviewed implementation `4994871`.
Actions now replay only on an explicit pre-write expiry result after a usable
Clerk renewal, at most once. Workspace/role denials and all throws are excluded.
All action producers and callers migrated together; HTTP read guards retain null
failures, Intake retains its structured signal, and retries keep the original
workspace/operation ID while deriving identity afresh. Protocol and caller map:
`docs/testing/action-session-recovery.md`.

Evidence: `/private/tmp/lane-spec-169-evidence.md`. Bootstrap 52, full app 1,814
passed/one skipped, UI 560, typecheck, lint, design, production build and bundle
checks passed. Browser checks against
the pinned staging fixtures passed: aborted-save manual retry, actual pre-write
expiry followed by exactly one renewed replay, and revoked-session Intake draft
continuity on desktop/mobile in both themes. Fixtures were owned and cleaned by
the existing guard; no production mutation, migration, AI call or deployment.
Build/browser verification uses installed Node 24; Node 26 exposed a local Next
module-resolution failure. The product and dependency configuration are unchanged.
Standards and Spec reviews have no unresolved findings; the redundant test
assertions identified by Standards were removed in `4994871`. Continue with #170.
This does not complete the full #167 spec.

## #167 integration underway — #168 integrated; #169 next

Spec [#167](https://github.com/Nikhilsharma-lab/Lane/issues/167) is in progress on
`codex/spec-167-integration` at `/private/tmp/lane-spec-167`. Ticket #168 is merged
at `f7fa801` after updating to `origin/main` (`d2491bc`). Its disposable test
database naming, validated connections and run ownership changes include the
review fix `ee3a824`; the merged tree exactly matches that reviewed implementation.

Implementer verification: bootstrap 52 passed; application 1,735 passed / one
skipped; UI 560 passed; typecheck and lint passed. Standards review has no findings;
the Spec review's port-routing finding is resolved. Evidence and review records:
`/private/tmp/lane-spec-168-evidence.md` and `/private/tmp/lane-spec-168-review-*.md`.
These are local checks only. No hosted database, staging or production changes
were made for #168. Continue with #169; the full #167 spec is not yet complete.

## October 23 — recovery fixes merged and deployed to production

PR #163 is merged at `03728f3372a6d6b76938493e5e7ff052f8a64629`: expired-session
return to the exact Intake review, current browser selectors, inspected row/selection
baselines, and the local E2E app using transaction pooling. Production and staging
already have migrations through 0034; no new migration was required for this release.
The production backup and verified 0033/0034 receipt were inspected at
`/Users/nikhilsharma/Documents/Work/Lane/backups/production-0033-0034-2026-10-23/`;
the backup contains all three 0020 attachment columns and the discard constraint.
The earlier claim that production still needed 0033/0034 was stale.

- Staging runtime pooling uses 6543 (`prepare: false` already in the app). Missing
  staging 0020 was repaired after verified pg_dump, rolled-back dry run and
  ON_ERROR_STOP application; original values in six table snapshots were preserved.
  Receipt: `backups/staging-0020-repair-2026-10-23/` in the recovery checkout.
- Deployed the exact release source to staging:
  `dpl_2J1tdPVER9gy14auAamMMSoXoBe5`, `lane-staging.vercel.app`.
- Production is live on `dpl_7vH2yBcnjesmQ3bYBkXSJtXEH7bd` at
  `https://app.uselane.app`, source `03728f3` (same tree as release archive `9e84f7d`).
  Signed-in Requests list, saved Request detail and loaded Journey were visually
  verified with correct styling. Anonymous login returns 200; Intake redirects to
  login while preserving its full return URL. No production Request was mutated.
- First candidate `dpl_8ZxU5ZE9Tb6ccUNV2icko2YrhDSm` loaded data but rendered broken
  component styles. It was immediately rolled back to `dpl_GWNv4i7n6ixdJuDbdrNBQ5q3V33H`.
  Rebuilding the identical source with `--force` and without `--with-cache` resolved
  the rendering failure; the replacement was visually checked before promotion.
  Old build cache is the suspected cause, not a proven root-cause diagnosis.
- All PR CI checks passed: typecheck, lint, design checks, build/bundle and tests.
  Local unit run: 1,541 passed / one skipped. Local browser recovery passed desktop
  and mobile in light/dark, including save and draft clearing. Focused attachment
  permissions, comment recovery, isolation, row identity and selection checks passed.
- Hosted signup and expired-session Intake recovery passed on the new staging
  deployment (desktop/mobile, light/dark, exact draft restoration, save and clear).
  Command-palette hosted E2E failed an input-focus assertion; the dialog opened but
  its input did not retain focus. It is not a fully green browser suite.
- Synthetic staging LAN-31 and LAN-33 remain In progress from pickup verification;
  LAN-34 remains Open. No production Request was changed by recovery checks.
- Manual failed-upload/Retry/Leave-page and Show it acceptance remain incomplete.
  The earlier browser extension file permission blocked manual uploads; automated
  real private upload/download and access rejection passed.

Release work is isolated in `codex/production-recovery-2026-10-23` at
`/Users/nikhilsharma/.codex/worktrees/lane-recovery-20261023`. The original research
checkout was preserved. Deployment input is a clean Git archive (913 files, about
6 MB); no environment files, backups, traces or local build output were uploaded.

## October 23 — production 0033 + 0034 applied; #127 deployed (user-approved)

**Production (`tcfwabpoiydvfqxhtkur`) and Lane Staging both have 0013 → 0034. Next migration: 0035.** Production
ran from `backups/production-0033-0034-2026-10-23/` (`run.sh` → `migrate.cjs`): verified backup (3 Requests, 1 file,
1 Project), rehearsal on a local restore, then 0033 and 0034; verify: every migration present, nothing lost, every
Request unchanged (incl. `updated_at`), `done_at` on exactly the Done Requests. The connection string came from
Supabase via the clipboard (Vercel's production `DATABASE_URL` is Sensitive and cannot be pulled) and was deleted
after. The owner then reset the production database password, updated Vercel's production `DATABASE_URL`, and
deployed `main` (PR #139); the live journey was checked by the owner.

## October 22 — staging 0033 + 0034 applied; journey e2e passes (user-approved)

With the user's explicit approval: verified backup and a local-restore rehearsal in ignored
`backups/journey-0033-0034-2026-10-22/` (22 Requests), then 0033 (drop `request_review_state`) and 0034
(reminders, `done_at`, `picked_up_at`) applied to **Lane Staging**. Verify: all checks true; every Request row
unchanged (incl. `updated_at`), nothing lost, `done_at` on exactly the 8 Done Requests. _Production got 0033 + 0034 on
October 23; see the entry above._ The journey e2e
(`request-release`, `request-outcome`, `request-reviewers`, `reliable-request-lifecycle-actions`) then passed on
staging, one worker (parallel runs hit Clerk's "Too Many Requests"). `command-palette.spec.ts` fails in its guest
fixture (Clerk Not Found creating an `org:guest` membership): pre-existing, unrelated to #127.

## October 22 — #137 journey e2e authored, awaiting a hosted run (branch `journey-127`)

The e2e for the #127 journey is updated but **not run**: Lane Staging has 0031 and 0032, and these specs also need
main's 0033 and #127's `0034_reminders_and_done_time.sql` (renamed from 0033 when `main` was merged in; applying
them is a separate approved step with a verified backup and dry run). Run them on staging after that.
Typecheck and lint pass.

- `e2e/request-release.spec.ts`: Mark Done → "Is it live?" → "Yes, record release" records today's release in
  the prompt (Undo Done ends); with a 7-day agreed window (the plan's shortest) the Measuring step shows
  "Due in 7 days" and the list row carries no due tag and is not under `/?status=due`; then correction and handover. 1440/390,
  light/dark.
- `e2e/request-outcome.spec.ts`: Mark Done → "Not yet" brings Undo back; release from the timeline's Done step;
  closing without a result shows the Closed step. 1440/390, light/dark.
- `e2e/reliable-request-lifecycle-actions.spec.ts` answers "Not yet" after Mark Done (and reads the phone state
  line's name); `e2e/perf.spec.ts` (LANE_PERF_MUTATE=1) answers "Not yet" before Undo.
- Shared helpers: `e2e/helpers/journey.ts`; `createRequestThroughIntake` takes `windowDays` (7/14/30/90).

## October 22 — architecture review work merged; staging has 0031 and 0032

The architecture-review candidates are merged to `main` (#80–#125; W4 keyboard shortcuts waits for #109, the
command palette). Database: **Lane Staging (`jznepeqghjixcrpuddym`) has 0031 and 0032.** 0031 was found already
applied and complete on 2026-10-22 (no record of who applied it); another session applied 0032 that day from
`backups/staging-0032-2026-10-22/`. Both were checked against the verified backup in
`backups/reviewers-0031-0032-2026-10-22/` taken just before 0032: 14 Requests, every Request row unchanged, no
comment or file lost, `notify` and the reset trigger match `0032`. Migration `0033` (drop the unused
`request_review_state`) is written and passes locally; not applied anywhere.

**Production (`tcfwabpoiydvfqxhtkur`) has 0028 → 0032, applied 2026-10-22 under the owner's explicit approval.**
Verified backup and row snapshots in `backups/production-0028-0032-2026-10-22/` (3 Requests, 1 file, 1 Project);
the backup was restored into a local database and 0028–0032 rehearsed there first; afterwards every check passed
(all five migrations present, no Request, comment, file, notification or Project lost, Request content, status
and priority unchanged). The pulled credentials were deleted. The production database password was reset by the
owner the same day, so Vercel's production `DATABASE_URL` must hold the new password before the site connects.
Production deploys are manual (GitHub shows only Preview deployments); `main` can be deployed once 0033 has run
on staging and then production, or before 0033, which only drops an unused function.

Other notes: each worktree's test suite now resets its own `lane_test_<copy>` (#122); `pnpm bundle:check`
baseline reset with a written waiver (#128).

## October 21 — #74 optional reviewers built: #75–#78 (branch `lifecycle-simplify`)

Spec [#74](https://github.com/Nikhilsharma-lab/Lane/issues/74) is built on `lifecycle-simplify`. Migration
`0031_simple_request_agreement.sql` holds all of it. _Applied to staging by 2026-10-22; see the entry above._

- **#75 reviewers replace the PM/Designer/Developer agreement.** `0031` stores an ordered reviewer list; filled
  seats convert (agree → Looks good, request changes → concern, withdraw → unanswered), the requester's own seat
  and empty seats are dropped; the database validates the list. Actions in `reviewer-actions.ts`: `addReviewers`
  (any non-guest member; not guests, self or the requester; invitations admin-only; hidden cap 20),
  `removeReviewer` (requester or admin), `answerReview` (named reviewer only; concern needs a reason; an invitee
  once accepted and verified), `readReviews` (profile role, departed reviewers greyed out), `loadReviewerPeople`.
  Pickup never checks reviews; nothing changes after pickup. Release no longer checks agreement (earliest exposure
  = creation date). Follow-ups copy reviewers unanswered, minus the follow-up's creator, and ask each of them
  (`review_requested`) in the same transaction. The Reviewers list (`request-reviews.tsx`, in the journey timeline's Open step since #134)
  replaces the three-seat picker. Seat conversion is checked from `src/test/agreement-seat-fixtures.sql`.
- **#76 edits reset reviews; notifications; optional question.** A `0031` trigger resets every answer when the
  content of an Open Request changes (not priority), bumps the revision and notifies reviewers who had answered
  (`review_reset`); edit actions call `nameReviewResetActor` (sets `lane.actor_id`) so the editor is named. Adding notifies each reviewer
  (`review_requested`, with the optional question in `notifications.detail`); answers notify whoever added the
  reviewer (`review_looks_good` / `review_concern` with the reason). No self-notifications; bell only.
- **#77 pickup confirmation and list marker.** `request_review_state` (in `0031`) gave list and detail loaders
  the open concerns and unanswered count (_replaced 2026-10-22 by `reviewStatesOf` in the app, #111; 0033 drops it_). One shared "Pick up anyway?" dialog (`pickup-confirmation.tsx`) serves
  the detail button, status control, row menu and bulk bar (one combined dialog). The reviewers panel reports
  what it last read to the dialog, which prefers it over the loaded copy, so a reviewer just added, removed or
  answered (page or preview) is never skipped. "N concern(s)" marker on Open rows only.
- **#78 reviewers while creating.** A Reviewers property sits beside Project / Labels / Priority on the compose
  step (`request-reviewers-picker.tsx`, subtext "Add people who should look at this before work starts.
  Optional."), hidden for guests and when editing; once someone is picked it offers the same optional question
  as detail (500 characters), saved as each reviewer's note and sent as the notification detail. The picks are
  read back on Review Request. `saveRequest` takes `{ nominees, note }` as a third argument, outside the signed
  triage token, and checks them with the same rules as adding from
  detail (shared `appendReviewers` / `notifyReviewers` in `src/lib/request-reviewers.ts`). Reviewers and their
  notifications are written in the same transaction as the Request; an invalid reviewer creates nothing and
  sends the composer back to the picker. Picks and the question are kept in the intake draft (`reviewers`), so a
  reload restores them; older drafts still load.

Review fixes (2026-10-21): agreement-era code names were renamed to reviewer names (code only; DB tables,
columns, migration 0031 and the stored `nominee` JSON key are unchanged): `reviewer-actions.ts`,
`request-reviewer-rules.ts` (was `request-agreement.ts`), `workspace-roster.ts`, `request-change-store.ts`
(`mutateReviewers`, `RequestChangeError`), `request-progress.ts`, `RequestReviews`, `ReviewerIdentity`.

Verified locally: typecheck, lint and the vitest suite. Server-action tests: `reviewer-actions.test.ts` and
`src/app/(app)/intake/create-reviewers-actions.test.ts`. The hosted Playwright spec `e2e/request-reviewers.spec.ts`
now covers create with a reviewer → concern → pickup confirmation → pick up anyway → read-only list; it has not
been run (needs hosted credentials). No Storybook stories.

## October 21 — agreement simplified (branch `lifecycle-simplify`, migration 0031)

Nikhil rejected the built agreement panel ("they are agreeing to build the request"). Decisions: no agreement
form fields, no Discovery/Delivery dropdown; agree or request changes with a reason; an edit clears every
decision (DB trigger `reset_agreement_on_edit`); no concerns, withdrawal, linked replacement or Superseded;
requester or admin deletes before pickup (hard delete, files removed from storage); after pickup, close without
a result: Rolled back / Can't be measured / Other. Release audience is now the Request's "Users" field.
0028–0030 are unchanged because staging already ran them; `0031_simple_request_agreement.sql` converts
(open Superseded rows return to Open; old exception codes map to the new three). Verified on a scratch copy of
lane_test with old-shape rows. Unit tests, lifecycle stories, design check, CI-env build and bundle gate pass
(`/requests/[id]` −5.2 KB). E2E specs updated but not run. Not applied to staging or production.

## October 21 — staging 0028 → 0030 applied (user-approved)

Local Create Request failed with "Request not created" because `.env.local` points at Lane Staging
(`jznepeqghjixcrpuddym`), which lacked 0028–0030; Drizzle's insert names every schema column. With the user's
explicit approval: verified backup in ignored `backups/lifecycle-0028-0030-2026-10-21/` (13 Requests, sha256 in
`manifest.json`), rolled-back dry run passed, then 0028, 0029 and 0030 applied in one transaction. All 13
pre-existing Request rows are unchanged; LAN-31 "Test" was created by the user afterwards. Production is
untouched. Still not done: the release and outcome e2e on staging, and any production migration.

## October 21 — #60 actual impact and permanent closure implemented locally

Implemented [#60](https://github.com/Nikhilsharma-lab/Lane/issues/60) per the approved
[contract](superpowers/plans/2026-10-21-outcome-closure.md). The current release/outcome owner closes with a
measured result from the UTC due date: the actual is recorded against the agreed baseline/target, every agreed
guardrail needs an actual (held/breached shown, never a gate), plus evidence and observation period. Any result
direction closes. A reasoned exception can be recorded any time: not launched (before release only), rolled
back or inconclusive (after release), or measurement unavailable. Superseded is unchanged. Closed never reopens:
the owner appends corrections, only for parts the closure kind has. An admin can still transfer a closed Request
when the owner loses access. Any active non-guest member can create linked follow-ups after release, with copied
context and fresh agreement. The original's obligation is untouched. Outcome panel on Request detail; detail
shows Closed / Closed with exception / Superseded.

Migration `0030_request_outcome_closure.sql` adds `requests.outcome_closure`, `closure_corrections` and
`follow_up_of`, and v2 exception codes (no new table). Local lane_test only.

Local verification: 1,233 application tests passed (1 existing skip); outcome actions 11 and schema 6 tests;
6 outcome stories plus release/agreement stories passed; typecheck, lint on changed files, design checks and
build passed. Full Storybook: 605 passed, 4 failed. Three are the known baseline failures (detail Default/In Progress,
Copy And Search In Workspace). Requests/Labels "Prefix Matching And Stable Count" also fails with the
outcome preview mock removed and imports nothing changed here; it is untriaged. Standards and Spec reviews ran.
Fixed: trigger revision/Superseded holes, Superseded transfer, correction fields per closure kind, owner-vs-admin race test.

**Not done:** `e2e/request-outcome.spec.ts` (exception, correction, follow-up, transfer at 1440/390 light/dark)
is authored, not run. Hosted measured closure can't reach a deadline. Before hosted 0030: verified backup,
staging 0028 → 0029 → 0030, run the release and outcome e2e there. No push, hosted migration or deployment.

## October 21 — #59 release and measurement implemented locally

Implemented [#59](https://github.com/Nikhilsharma-lab/Lane/issues/59) per the approved
[contract](superpowers/plans/2026-10-21-release-measurement.md), resuming Codex work that stopped before
verification. The creator/current owner records a past or present UTC exposure date, the agreed audience and
evidence after Done with a valid agreement. Relative deadlines start from exposure; fixed dates stay fixed.
Due today on the due date, then N days overdue. Nothing auto-closes, no cron. Owner-only reasoned corrections and
voids append to immutable history; corrections reuse the frozen agreement snapshot, so a departed participant
cannot block them. A Clerk admin may transfer ownership only when the owner has lost access; authorship is kept.
History and owner names come from saved profiles, so departed owners and guests see names, not IDs.
Release freezes agreement, superseding and Done undo. Done priority is hidden in rows, row menus and detail, never erased.

Migration `0029_request_release.sql` adds nullable `requests.release_state` (no new table). Local lane_test only.

Local verification: 1,215 application tests passed (1 existing skip); release actions 15 passed; typecheck,
lint on changed files, design checks and production build passed. Full Storybook: 596+ passed; the 3 remaining
failures (detail Default/In Progress 33px row, Copy And Search In Workspace) are the persistent ones recorded for #58
on baseline. Four Mark Done story failures caused by the Done state line dropping priority were fixed.

**Not done:** `e2e/request-release.spec.ts` (hosted three-member acceptance, light/dark, 1440/390, transfer)
is authored but not run. Before hosted 0029: verified backup, staging 0028 then 0029, run the e2e there.
**Decided by Nikhil (October 21):** a fixed window stays due on its agreed end date. Exposure cannot predate
the UTC date the agreement became complete (the last agree decision), for releases and corrections; all current
Requests are dummy data, so legacy exposure is not a concern. The e2e therefore records today's exposure and
checks the live countdown; due/overdue boundaries are covered by controlled-clock tests and stories.
No push, hosted migration or deployment.

## October 21 — #58 agreement implemented locally

Implemented the approved persistence contract for [#58](https://github.com/Nikhilsharma-lab/Lane/issues/58):
three explicit named decisions, immutable commitment/history, locked pickup/Done guards, durable concerns,
participant replacement, corrections and linked creator-confirmed Superseded exceptions. Existing work
statuses remain unchanged. REQUIREMENTS.md and lane-roadmap.md are reconciled.

Local verification: 1,197 application tests passed (1 existing skip), 7 agreement Storybook tests passed,
typecheck/lint/design checks and production build passed. Full Storybook: 588 passed, 5 failures;
2 Intake recovery failures passed on recheck, and the 3 persistent search/detail failures reproduced on
baseline e3f8360. Both review axes cleared implementation findings. See
[rollout evidence and gates](operations/request-agreement-rollout.md).

Migration 0028 has run only in disposable local lane_test. The real three-member browser suite is authored
and typechecked, not executed on hosted providers. Verified backup, staging migration and multi-user
acceptance are still required before deployment. No push, hosted migration or production deployment.
Pre-existing tracker/spec/AGENTS edits remain outside this commit.

## October 21 — Three implementation tickets published

Nikhil approved consolidating the lifecycle work into exactly three tickets. Published through to-tickets as native sub-issues of #57, each labelled `ready-for-agent` and `enhancement`:

1. [#58 Agreement before work starts](https://github.com/Nikhilsharma-lab/Lane/issues/58) — no blockers; current frontier.
2. [#59 Release and measurement](https://github.com/Nikhilsharma-lab/Lane/issues/59) — natively blocked by #58.
3. [#60 Actual impact and permanent closure](https://github.com/Nikhilsharma-lab/Lane/issues/60) — natively blocked by #59.

Read back and verified exact ticket bodies, labels, parent relationships and blocking edges. Parent #57 title/body/state are unchanged. Each ticket includes acceptance criteria and the approved test boundaries; unresolved timing/release recovery decisions remain explicit in #59. No product implementation or deployment occurred. Next work begins with scoped planning for #58.

## October 21 — GitHub issue tracker and Request lifecycle spec

Configured GitHub Issues for `Nikhilsharma-lab/Lane` in `docs/agents/`; AGENTS.md points to the tracker, default triage mapping and domain rules. User confirmed all five default workflow labels and existing server-action/database tests plus browser acceptance. Created four missing labels; reused `wontfix`.

Published and read back [issue #57](https://github.com/Nikhilsharma-lab/Lane/issues/57), “Request agreement before pickup, creator-owned release and outcome closure”, with `ready-for-agent` and `enhancement`. The published body matched the local spec at publication. Local copy: `docs/specs/2026-10-21-request-agreement-release-outcomes.md` (includes the issue backlink). Captures all 26 interview decisions and 51 user stories. Next: bounded implementation planning, starting with agreement before pickup; reconcile requirements/roadmap. Product implementation, schema decisions and production deployment were not performed by this spec task. Tracker/spec files are local uncommitted changes; issue and labels are live on GitHub.

## Production promotion preparation — October 20

### Current status — production promoted, final authenticated checks pending

**Temporary credential cleanup completed:** Stopped confirmed local password-entry Python helper PID15460 on127.0.0.1:8769. Removed `/private/tmp/lane-prod-db-password-20261020`, `lane-clerk-prod-20261020.env`, `lane-prod-existing-20261020.env`, `lane-prod-redis-token-20261020` and `lane-db-password-entry.py`. Backup archives and separate recovery key retained. This supersedes pending-cleanup notes below.

**Second-account acceptance / reported flicker:** User reported flicker after second Google signup. Chrome disconnected; error logs for 16:09:10–16:24:10Z returned no server errors. After reconnect, new Chrome tab654163522 (`flickerTab`, browser3) showed the distinct second account in Profile with PM role and its own “nikhil's Organization”. Requests settled to “No Requests yet”, with no Project2; browser warning/error capture was empty. Direct navigation to first workspace LAN-1 returned “This Request can’t be opened … not available in this workspace”, exposing neither content nor file controls. Screenshot `production-workspace-isolation.png`. Returned to Requests and full reload also settled normally. **Earlier flicker was not reproduced, diagnosed or fixed; no code/config change made for it.** Cross-workspace list/detail denial now has live production evidence. A forged attachment-download action from the second account remains untested; do not claim this separately passed. Tab left at test workspace Requests. Temporary DB/Clerk credential/helper cleanup remains outstanding.

**Latest acceptance — Redis repair verified live:** Redeployment `dpl_2qhTPXj8mnB36KcjVGysRygEFtp1` is READY and aliased to app.uselane.app; compilation, TypeScript and all 19 pages completed. Refreshed browser restored unsaved draft; reselected test attachment. AI review succeeded, Request **LAN-1** (`39bd6680-c258-46e4-a3f0-1a7a6347dcb8`) saved with one private 100-byte attachment. Downloaded `/Users/nikhilsharma/Downloads/lane-production-verification.txt` matches original by `cmp` exit0. Reload preserved content/file, pickup changed to In Progress, Mark Done and reload confirmed Done. No comments posted. Disposable test Request intentionally remains, clearly titled “Production verification — Request and attachment flow”. Screenshot `production-request-verified.png`; IAB7 (`draftTab`) deliverable. Runtime error query 16:06:49–16:11:49Z returned zero errors. Anonymous Chrome access to exact Request redirected to `/login`.

**Remaining release gate:** Fresh cross-workspace production isolation and unauthorized attachment access still unverified. Chrome654162632 (`isolationTab`) at production signup is handed off; user asked to use a different Google account and create a separate test workspace, not join Nikhil’s Organization. Original user workspace remains IAB6/7. No need to repeat same-workspace happy-path acceptance. New Redis token temporary file removed after successful deployment/use; older DB/Clerk temporary credentials and password helper cleanup remain pending final checks.

**Redis provisioned under explicit approval:** Created Free `lane-production-ratelimit`, ID `3b34a94b-3669-4bb1-9f00-7ef4eccbe0da`, Mumbai ap-south-1, endpoint `mint-glider-165616.upstash.io`, TLS enabled, no payment method. REST health returned PONG. Updated Vercel `KV_REST_API_TOKEN` and `KV_REST_API_URL`; those pre-existing entries have combined Preview/Production scope, so both scopes on lane were updated (lane-staging untouched). New token temporarily held mode0600 at `/private/tmp/lane-prod-redis-token-20261020`; remove after verification. First clipboard capture was empty and CLI rejected it without mutation; token successfully captured from explicitly revealed REST snippet, then hidden, and both env updates succeeded. Redeploy of exact prior source is running: `dpl_2qhTPXj8mnB36KcjVGysRygEFtp1`, `lane-qcwbshq7w-hinikhilsharma-1847s-projects.vercel.app`. Live acceptance still pending. Optional Clerk provider read returned HTTP403; do not treat it as verified provider metadata.

**Redis recovery continuation:** User signed in to direct Upstash console. Personal account has only inactive/deleted `lane-production` (`22425e6a-fa4d-4216-b013-026464355241`, Singapore), not the Vercel archived resource. Restore dialog says free databases are deleted after 14 days inactivity and restore needs a new target. Prepared a fresh `lane-production-ratelimit` in Mumbai (ap-south-1), Free plan, no read replicas, eviction off, final confirmation explicitly Monthly $0, TLS/REST/persistence. **Create not clicked.** Action-time approval requested for creating credentials, storing URL/token in Vercel lane production and redeploying. Screenshot `free-production-redis-review.png`. Chrome654162623 remains at final Create screen (`upstashRecovery`); IAB7 (`draftTab`) keeps the unsaved verification Request and selected attachment. No provider/account/billing/environment changes in this continuation.

**Latest authenticated acceptance, October 20:** User replied ready after production Google signup. IAB tab6 shows signed-in Nikhil Sharma, Nikhil’s Organization, Requests without database errors; user-created Project2 appears in a separate Intake tab. Prepared clearly labelled disposable verification Request in IAB tab7 with a 100-byte text attachment, pass/fail measurement and seven-day window. Attachment selected via supported file chooser, but **no Request saved or attachment uploaded**: Review returned “Review unavailable right now”. Vercel production logs confirm `[rate-limit] Check failed — AI review unavailable` at 15:53:45Z (also two earlier user attempts).

Root cause evidence: Vercel linked `lane-ratelimit` Upstash resource `87e82d5c-ecf6-4492-b860-d6f0bd951924` explicitly says **Archived due to inactivity**, status Uninstalled, old Free plan. Integration `icfg_2NwjQUrjDC37uTI8Hxtsq4d5`, store `store_EiAksFturQWQ5kcV`. New Vercel provisioning screen offered paid plans only; cancelled without creating/paying/changing credentials. Direct Upstash console requires sign-in. Chrome tab654162623 (`upstashRecovery`) handed off; async question asks user to sign into owning account so free recovery can be assessed. Screenshot `production-redis-archived.png`. IAB7 (`prodAcceptance`) preserves unsaved test draft and file selection; IAB6 (`privacyReview`) is user's signed-in workspace. Do not bypass fail-closed rate limiting or reuse staging credentials without checking environment ownership. Restore service, redeploy if credentials change, then finish Request/attachment and fresh production tenant isolation checks. Temporary credential cleanup remains pending.

**Latest, superseding privacy/Google blockers below:** Nikhil approved operator “Nikhil Sharma in India”, proposed deletion/retention policy and publication. `/privacy` is now public with effective date 20 October 2026, linked from the shared auth shell. Draft notes removed. Manual deletion and backup procedures record the approved 3-working-day acknowledgement, 30-day completion target, shared-content personal-information review, and 28-day maximum retention; no automated job was created. Typecheck, scoped ESLint, design/token/provenance and whitespace passed. Staging deployment `dpl_Bk6FXJWMbJQEcAPSFxhi87SPZZb3` built and rendered the policy; production `dpl_DedXu3VtgMhXU8S9mSfoMmHoUXHX` built READY and aliased to app.uselane.app. Live policy read and auth Privacy link verified. Code committed as `931b31f`.

Saved `https://app.uselane.app/privacy` in Google branding. Published OAuth and verified explicit **In production** status (External audience) in `uselane-production`; screenshot `google-in-production.png`. Only basic identity/email/profile scopes requested, no extra paid service or upgrade. Production signup renders Continue with Google and Privacy policy. Chrome tab654162602 (`prodGoogleCheck`) handed off for user Google signup/workspace creation; async question asks ready at Requests. End-to-end Google callback, authenticated production Requests/intake/attachments and fresh tenant isolation remain pending. Policy IAB tab6 (`privacyReview`) now points to live production, not local draft. Google tab654162576 (`googleSetup`) shows Audience/In production. Temporary DB/Clerk files and password helper remain for final verification; cleanup still pending.

Privacy review continuation: user requested a privacy-policy page for review and confirmed contact `uselaneapp@gmail.com`; did not confirm operator legal identity/country. Prepared standalone, self-contained HTML review artifact `artifacts/privacy-review-2026-10-20/privacy.html` (no app route or production deployment). Open and visually inspected at `http://127.0.0.1:8771/privacy.html`, IAB tab6 (`privacyReview`), loopback static server exec session23233 serves ONLY that artifact directory. Review uses current code evidence for Google profile, AI title/description, storage, Clerk tenancy, browser drafts and conditional GlitchTip reporting. Draft clearly flags unapproved operating commitments: legal operator, 3-working-day acknowledgement/30-day deletion target, shared-content handling, 28-day backup expiry, no-sale/ads and adult-work audience. Backup schedule is not verified implemented. Do not publish draft notes or claim legal compliance. Screenshot `privacy-review.png`. User review/publication approval and settled operator/retention commitments remain necessary before converting to public `/privacy`, linking from auth/home, and completing Google publishing. Existing Google production sign-in button works to account chooser; app remains Testing.

Google sign-in continuation: user approved creation/storage/enablement of production Google OAuth. Created `Lane Production Web` client in Google Cloud `uselane-production`, owner `uselaneapp@gmail.com`, origin `https://app.uselane.app`, callback `https://clerk.uselane.app/v1/oauth_callback`. Client ID `275996370256-91arb425kepkfnk7ve89se0271cho9uo.apps.googleusercontent.com`; secret transferred in memory to existing Clerk production and saved, no local JSON download. Enabled connection and separately saved Enable for sign-up/sign-in=true (AX click on switch had no effect; focused Space worked). Live production login/signup now render Continue with Google; clicking reaches Google's account chooser with only openid/email/profile scopes. No completed Google signup yet. Screenshot `production-google-signin.png`. Google publishing remains BLOCKED: Publish app disabled pending Branding completion; app name Lane, support/contact email, homepage and authorized uselane.app domain saved, but public privacy-policy URL missing. No privacy route found in current repo; async question asks user for existing URL or approval to prepare policy page for review. Google remains Testing; do not claim broad production OAuth acceptance. Chrome tab654162576 (`googleSetup`) Audience; tab654162602 (`prodGoogleCheck`) Google account chooser; IAB tab1 Clerk production Google; IAB tab5 production login. All handed off. A bundled UI action was rejected because auto-review interpreted it as Download JSON; used separately verified Save and semantic OK close, no secret download. No paid upgrade/billing.

Production is now on the corrected Clerk release, deployment `dpl_G2Z2ET8oiR8VCza6KwqmBGrJyCBh` (`lane-grkjd6twx-hinikhilsharma-1847s-projects.vercel.app`), promoted successfully to the lane project. `https://app.uselane.app/login` renders “Sign in to Lane”, production email authentication, no Development badge. Live screenshot `production-lane-live.png`. All canonical migrations 0013–0027 applied to production with ON_ERROR_STOP and exit0; `/private/tmp/lane-cutover-verify.sql` passed against production. Logs in ignored backup directory. Every old application row matched the off-machine backup immediately before apply after normalizing both PostgreSQL sessions to UTC; initial hash mismatch was timestamp rendering only. Legacy waitlist table remains, by canonical migration behavior. Old application rows were discarded under the user's explicit approval. No staging rows transferred.

The first authenticated staging check caught “Unsupported database pool type”: `attachDatabasePool` does not accept Postgres.js. Added a real-client VERCEL=1 regression; it failed with the exact error, then passed after removing that incompatible helper (Postgres.js still uses prepare:false, max8, idle_timeout20 and verified TLS). All 21 connection/TLS/host-guard tests, typecheck, scoped lint and whitespace pass. Corrected staging deployment `dpl_66j9oEAE8ZNBrGhRbYE7r8mYGkUq` (`lane-staging-nvh9ouaay-hinikhilsharma-1847s-projects.vercel.app`) now renders all 13 Requests in user's signed-in workspace and LAN-18 detail/measurement plan. Screenshot `staging-database-fixed.png`. No new attachment mutation or fresh cross-workspace acceptance was completed in this turn; do not imply those passed.

Disabled and saved Supabase production project's GitHub “Deploy to production” toggle before pushing, so GitHub cannot independently run production migrations. Vercel main auto-deploy remains disabled. Commits `a043f8b` (measurement layout) and `ec620d8` (Vercel DB fix) pushed and remote main verified `ec620d8965c1fdd915e6d0198bbfb944afc08e0e`. Main includes prior merged settings PR54 `ce0bd7f`. Exact tracked src/package/lock/Next/Vercel file comparison between live release source and current checkout reports no differences. Handoff doc remains dirty; debug-storybook.log excluded.

User is asked to sign up at production, verify email and create a fresh workspace, then reply ready. IAB tab5 (`prodLive`) is handed off; Chrome tab654162566 (`stageLive`) remains signed into staging. Remaining: production onboarding/Requests/intake/attachments checks, fresh tenant isolation verification, relevant runtime logs, handoff update and credential cleanup. Production currently offers email authentication; staging Google development credentials were not copied. Restricted temporary DB/Clerk key files remain necessary for final verification; remove when finished and stop loopback helper on port8769. The notes below are chronological preparation history and superseded wherever they say no migration/promotion.

Nikhil requested everything from staging be promoted to production, explicitly approved production in the existing Lane Clerk app and saving its keys/service credentials in Vercel, and confirmed all production records are disposable test data after a verified backup. Do not ask for these decisions again. No paid upgrade or staging-data transfer is authorized.

Checkout fast-forwarded from `790f81a` to main `71064829e4014944ff57803acc80336cc852d3be`, preserving the measurement layout refinements below. No release commit/push, hosted app deployment or production database migration yet. `debug-storybook.log` is unrelated and must not ship.

Live Vercel inspection: production remains pre-Clerk `826e509`, deployment `8R5xG3aFDmQTRjtuUp51Lun6P3zt`; hosted staging remains `8490730`, deployment `2CbhmNwtWKgeQoyMWVgtaoai2dtd`. Hosted staging does not represent the current candidate. CLI inspection corrected the earlier dashboard finding: production already has Anthropic, Supabase, database and KV credentials; do not overwrite these with staging credentials or export placeholders. Vercel CLI 64.5.0 authenticated, scope `hinikhilsharma-1847s-projects`; isolated `/private/tmp/lane-release-20261020/prod` is linked to `lane`. Remove its CLI-generated `.env.local` before uploading source because Next configuration force-loads that file.

Clerk mismatch resolved: Chrome was signed into personal `hi.nikhilsharma@gmail.com` and unrelated `pleasant-treefrog-8`; the original in-app browser is signed into `uselaneapp@gmail.com`, Lane's Organization, existing app `app_3JlFEUVKIBx0RKaO9zkIXh80ztV`. Its staging instance is `ins_3JlFEUdZ5q4X4z6DI7c8i7k0tYZ` (`thankful-caiman-3665`). Created free production instance `ins_3KxTLdcK6GfAdfcls6JjVg3HtCS` in that same app for `app.uselane.app`, without paid unlimited organization memberships. User completed email verification. Production publishable/server keys are saved in Vercel production only; restricted temporary key file `/private/tmp/lane-clerk-prod-20261020.env` must be removed when no longer needed. Never print it.

Added the five Clerk CNAMEs to Vercel DNS. Clerk now reports Frontend API, Account portal and all three Email records Verified; SSL certificates still Issuing at the last check. Production Organizations, membership requirement, hosted paths, branding and provider settings still need configuring/verification.

User has the production database password. A private loopback form on port 8769 is open for user entry; it saves only to restricted `/private/tmp/lane-prod-db-password-20261020`. Stop the helper and remove the temporary credential after use. Production project `tcfwabpoiydvfqxhtkur` backup, local restore/migration rehearsal and encrypted off-machine copy remain pending. Never print credentials. Existing canonical migrations through 0027 have staging evidence below; apply only after the runbook backup/rehearsal gates.

Fresh candidate verification: 1,154 application tests passed (one skipped; two files skipped), 48 measurement/search browser tests passed, TypeScript, scoped repository ESLint, design/token/provenance and whitespace checks passed. Isolated production-mode build completed using local staging configuration; this is not production-environment or hosted validation. Logs: `/private/tmp/lane-production-{tests,browser,build,lint}-20261020.log`. Generated release-build output and temporary tsconfig entries removed. Remaining: configure Clerk, verified production backup/rehearsal, deploy current source to staging and perform hosted acceptance, create production build without swapping domain, coordinated migration and promotion, production tenant/attachment checks. Main auto-deploy remains disabled deliberately.

### October 20 cutover continuation: password rotation and verified backup

User reset the production Supabase password and submitted it via private localhost form. Restricted credential file `/private/tmp/lane-prod-db-password-20261020` exists mode 0600. Verified session pooler authentication; first attempt after rotation failed, one retry passed. Verified the application PostgreSQL driver against production transaction pooler with TLS certificate validation using the dashboard-linked Supabase CA. Saved `DATABASE_SSL_CA` to both Vercel projects. Saved production `DATABASE_URL`, `POSTGRES_URL`, `POSTGRES_PRISMA_URL`, `POSTGRES_URL_NON_POOLING`, `POSTGRES_PASSWORD`; pooled URLs use `aws-1-ap-northeast-1.pooler.supabase.com:6543`, direct non-pooling URL uses `db.tcfwabpoiydvfqxhtkur.supabase.co:5432`. Vercel env add --force failed for four existing Postgres variables; dedicated env update succeeded. Credentials not printed. Existing deployment does not adopt updated env until redeployed.

Backups: ignored `backups/production-cutover-2026-10-20/production-public.dump` (57,240 bytes, SHA256 `0b2a169a73578921c13539102be0652e7a9ed0321e4f65abc3a978f1f76701bd`) and `production-auth.dump` (121,769 bytes, SHA256 `f4f3f9b36f0f033e5ce69749a056babd7a26df12b0dd4de0a0d5ca895c54e5bb`). Both archives listed and fully decoded. Public has nine tables including legacy `waitlist`, which canonical 0013 leaves intact. Restored into local `lane_prod_rehearsal_20261020`; all nine table row counts matched production. Missing local anon/authenticated/service_role roles added as NOLOGIN stubs before clean retry. Migrations 0013–0027 all passed in that local copy. `/private/tmp/lane-cutover-verify.sql` passed there: all eight new app tables have RLS/no forced owner RLS, no anon/authenticated grants, no old membership/invite tables, latest measurement/project-label schema and rolled-back Request numbering 1/2.

Encrypted combined backup `lane-production-before-cutover.tar.gpg` is 44,941 bytes, SHA256 `e407e29ba9718c292b296a9b29713ad0793cea65e5ed9351ced7be4e510351b0`; decryption matches original archive bytes. Separate `RECOVERY-KEY.txt` is mode0600. User explicitly confirmed DONE after uploading encrypted backup off-machine and safely storing the recovery key. Do not ask again. No production migration yet.

Clerk SSL certificates now Issued. Enabled Organizations in production: Membership required, 20-member free limit, default Member and creator Admin. Saved hosted component paths `https://app.uselane.app/login`, `/signup`, sign-out `/login`. Email verification sign-up/sign-in already enabled. Need final branding/providers/live acceptance.

Isolated release directories contain tracked current source only (including the three dirty measurement files), no local env, backups or debug log. First staging candidate `dpl_GxCR1GhQfCGGtMnWjyYeZFzie2qp` built READY but runtime was HTTP500 because current required KV credentials were missing. Added existing local staging KV_REST_API_URL/TOKEN to lane-staging. CA-only intermediate candidate `dpl_ASkfDwjeuiLnZ447cvhofzTayFcV` was still building; final complete-config staging candidate `dpl_2FMMJaPR2SZE3Ei9GKwas87FKLS5`, URL `lane-staging-8kipwu23l-hinikhilsharma-1847s-projects.vercel.app`, building in exec session2492. Check latest state before treating staging as ready. First staging browser attempts were ERR_BLOCKED_BY_CLIENT during HTTP500.

Production candidate built READY with --prod --skip-domain: `dpl_6bymr89DWFvmnajUiA13gZ8G2hjM`, URL `lane-ikz30frzt-hinikhilsharma-1847s-projects.vercel.app`. CLI assigned only fallback project alias; app.uselane.app promotion remains pending. Authenticated Vercel curl login check running in session89756, writes `/private/tmp/lane-prod-candidate-login.html` without printing content. Next: confirm runtime config and pk_live key; final staging acceptance; confirm backup still matches production; apply canonical migrations and verification then promote this Ready candidate. Verify storage and fresh tenant isolation, commit/push release and final handoff.

Latest checks: final complete-config staging `dpl_2FMMJaPR2SZE3Ei9GKwas87FKLS5` is READY, aliased to lane-staging.vercel.app; login HTTP200 and rendered Clerk form verified. Chrome tab654162566 is handed off for user login; async question asks user to sign in so hosted Requests/attachments acceptance can proceed. Production candidate protected login HTTP200 verified using `vercel curl` from the linked cwd (do not pass --cwd/--scope; CLI forwards those incorrectly to curl). HTML contains pk_live and clerk.uselane.app, no pk_test. Production attachment bucket verified read-only over verify-full TLS: private, 10MB, exact seven allowed MIME types. Clerk application name saved as Lane (shared application branding); paths saved; SSL issued. Screenshot `clerk-lane-branding-saved.png`. The three tested UI files are committed locally as `a043f8b`; no push yet. Production schema and app.uselane.app have not been promoted. Remaining gate: authenticated hosted staging acceptance, then migration/promotion and fresh production isolation verification. Before GitHub push, check production Supabase GitHub integration cannot apply migrations, per runbook.

## Latest continuation — October 20: workspace Labels

### Metric menu and inline value follow-up

Dropdown-size correction: removed the remaining comparison-only height override. Live metric and comparison triggers both measure 26px height, 10px horizontal padding and identical top alignment. Existing layout assertion now checks center alignment with the taller value input.

Single-row follow-up: guardrail metric, comparison and compact numeric field now share a wrapping flex row. The comparison/value group is capped at 352px; live LAN-18 value field measures about 186px. Unit inset stays intact. The 390px dark-mode existing layout test passes; actual open draft inspected without editing/saving. Screenshot `guardrail-single-row.png`.

Follow-up spacing correction: the threshold-row height selector accidentally enlarged nested unit buttons to input height. Scoped it to the comparison field only. Live Count and % controls now measure 26px inside 34px fields, with 4px top/bottom/right inset. Draft values were not edited.

Nikhil requested left-side selection, green right-side comparison symbols without brackets, threshold immediately beside comparison, four units in each numeric value field, and search/create custom metrics like Labels without a separate name/unit form. Shared MeasurementPlanFields now implements these in Intake and Edit. Metric search composes Arc Popover/Input/Button and shared picker geometry; selecting the same metric preserves values. Historical custom units remain available when reopening older records. Seconds/minutes convert; incompatible units clear numbers.

New and edited numeric plans use v4; immutable v2/v3 validation remains supported. Migration `0027_measurement_value_units.sql` was applied only to staging `jznepeqghjixcrpuddym` after a new verified archive in ignored `backups/measurement-units-2026-10-20/`. All 13 full Request rows remained byte-equivalent after JSON decoding. Staging verified all five comparisons across all four units and pickup readiness. Production untouched; no hosted deployment.

Verified so far: 92 focused application/database tests; 27 editor browser cases; 3 focused dark 390px cases; typecheck/lint/design contract/whitespace; isolated release build (18 pages). Broader Intake/composer/editor run: 151/153 passed. Two composer assertions still expected the old bracketed comparison name and separate custom-name textbox; both were corrected and passed in a focused five-case rerun. The Intake mode-switch case also passed separately. The full 153-case run was not repeated. Final isolated release build passes. Actual LAN-30 editor inspected without changing or saving its restored draft: comparison and value have equal top/height and an 8px gap. Screenshot `guardrail-inline-final.png`. A transient Turbopack CSS hot-reload message appeared; current CSS geometry and release build verified. No commit/push.

### Shared label tags and guardrail thresholds

Nikhil requested identical tag styling throughout Lane and guardrails with metric, comparison and value only. `LabelBadge` now owns the Arc small badge presentation in list, detail, search preview, review and Intake/Edit triggers; inline padding is 8px on both sides through the shared token. List overflow remains first label +N. Menu options keep their existing selection layout.

Guardrails offer <, >, =, ≤ and ≥. Current-value controls and guardrail pickup requirements are removed; primary baseline requirements remain. Historical current values remain stored. New plans use measurement version 3, with version 2 still readable and unchanged until editing guardrails. Inclusive at_most/at_least meanings are preserved. Shared comparison definitions drive validation, selection and summaries.

Nikhil explicitly authorized backed-up staging only. Verified archive and decoded export: ignored `backups/guardrail-thresholds-2026-10-20/`. Canonical migration `0026_guardrail_thresholds.sql` applied only to `jznepeqghjixcrpuddym`; all 13 complete Request rows were unchanged. Five comparisons and pickup readiness verified there. No production operations or hosted frontend deployment. Local app supports v3; hosted frontend parity still requires its normal release.

Verification: 102 focused application/database tests pass, including comparator round trips and primary-only pickup readiness. The full application run had 1083 passes and one old readiness expectation, which was corrected and passed in the focused rerun. TypeScript, full lint, design/token/provenance, whitespace and isolated `.next-audit` release build pass. Browser run: 155/157 passed; Hybrid Review Supporting Details timed out and passed its isolated rerun, and Long Project Keeps Check Visible encountered a fractional-pixel exact-equality failure and passed against its current tolerance assertion. The whole 157-case run was not repeated. Three focused 390px dark-mode cases passed, including shared tag computed-style parity and every guardrail comparison. Actual open LAN-30 draft was inspected without saving or changing its values. Screenshot `guardrail-comparisons.png`. No commit/push/deploy.

### Shared dropdown spacing and Label hover hint

Projects and Labels compose the same `request-picker-layout.module.css` panel/row rules. Actual-app
computed values match: panel padding 4px, row padding 0px 8px, row height 26px. Removed the Project
popover's independent space-y-3 layout. Unselected Label rows reveal the Arc checkbox border on
pointer hover (hover-capable devices) or keyboard focus; selected rows retain a plain checkmark.
Six focused browser tests pass, including exact padding parity in both themes and keyboard
hint-to-selection behaviour. Storybook's synthetic hover does not exercise CSS :hover, so that
synthetic assertion was replaced with the keyboard-focus transition; CSS hover uses the same border
rule. TypeScript, lint, token/provenance and whitespace checks pass. Actual LAN-30 menus inspected
without changing/saving its current five-label draft. Screenshots `project-shared-padding.png` and
`labels-shared-padding.png`. No database/production changes; full suite/build not rerun.

### Plain selection checkmarks in Labels and Projects

Nikhil requested no checkbox boxes and right-side selection marks in both menus. Labels retain the
shared Arc accessible toggle and check motion, with the visual border/fill removed locally; unchecked
rows have no drawn box. Project options now place their selected check at the right edge and omit
unselected placeholders. Long Project names truncate inside constrained grid rows, preserving visible
checks (live testing caught and fixed overflow from the existing long-name Project).
Both New and Edit consume these shared controls. Eight focused browser cases passed across the final
affected runs, including keyboard selection, plain check styling, light/dark and long-name placement.
TypeScript, lint, design/token/provenance and whitespace checks passed. Actual LAN-30 editor inspected,
with screenshots `labels-plain-checks.png` and `project-right-check.png`; no draft values changed or
saved, no database operations, and production untouched. Full suite/build not repeated for styling.

### Requests list badge restoration

Restored Arc small badges in `RequestProperty` after the Labels migration bypassed the existing pill presentation. List rows show the first label and a +N badge for additional labels, with all names preserved in the accessible trigger and existing popover. Token-based inline layout prevents multiline labels. No saved data or picker changes. Verified actual localhost list and the LAN-30 popover/Escape focus return. TypeScript, full lint, design checks, whitespace and 37 focused Requests/Labels browser tests passed. Release build and full browser suite were not rerun. Screenshot: `labels-restored.png` in the current visualization directory. No commit, push or deployment.

### Latest visual correction: menu width, selection alignment and Project icon

Removed the Labels menu's fixed 240px width; it now fits content within token-based 176–208px bounds.
Moved selection checkboxes to the right while keeping round colour dots next to names. The empty
shared ProjectMarker previously rendered transparent with no border/shadow; it now renders a Folder
icon everywhere that shared component is used. Selected Projects retain their established coloured dots.
Five focused browser tests passed, including measured menu width, indicator ordering, stable count,
Project scope and both themes. TypeScript, full lint, design/token/provenance and whitespace checks
passed. Actual LAN-30 editor inspected and left open; its restored draft was not changed or saved.
Screenshot: `labels-right-aligned.png` in the current visualization directory. No database or production
operations for this correction.

### Later October 20: type-ahead, stable count and Project scope

Nikhil explicitly requested the Linear no-match creation flow and then approved Workspace/Project scopes, with Project scope limited to the Request's selected Project. This supersedes the workspace-only follow-up below. Fixed prefix matching, removed persistent Create custom label CTA, matched count-pill dots to dropdown dots and kept the trigger's child component stable so Arc does not animate the entire label on every count change. Creation now steps through scope then colour, preserving keyboard focus and Back/Escape behaviour.

Canonical migration `0025_project_labels.sql` adds nullable Project scope with same-workspace foreign key and per-scope name uniqueness. Existing labels remain workspace-wide. Server authorization validates Project access; Request save and database trigger require Project labels to match the Request's Project. Incompatible selections remain visible/removable in the draft and cannot silently disappear. Guests still cannot create labels; their Project catalogue respects existing Project access. No new routes or management screen.

Fresh verified staging export and decoded archive: ignored `backups/project-labels-2026-10-20/`. Applied only to staging `jznepeqghjixcrpuddym`; all 13 complete Request rows and existing labels preserved. Actual localhost LAN-19: prefix `im` shows Improvement without Create; no-match Demo navigation opens Workspace/Website then colour. Created green Website-scoped Demo navigation, saved, reloaded/reopened, confirmed selection. Removed it and restored original No Project/Bug, saved again. Database comparison shows only LAN-19 updated_at differs from pre-migration; all context, measurement values, links and other Requests remain unchanged. The demo label remains reusable under Website. LAN-30's user draft was not saved or modified by this verification.

Checks: full application suite 1065 passed / 1 skipped, 103 files passed / 2 skipped; then expanded server authorization tests 5/5 passed. Label-flow browser regressions 3/3 and shared composer/editor/property regressions 85/85 passed. TypeScript, full ESLint, token/provenance and whitespace passed. Full 554-story suite and release build were not repeated for this follow-up. Screenshots `labels-scope-fixed.png` and `labels-project-saved.png` in current visualization directory. Production untouched; no commit/push/deploy.

Current checkout is `main` at `84d1315`, with prior Request/editor, Settings and error-monitoring work still uncommitted. The consolidation notes below are historical. No commit, push or deployment was made in this increment; preserve unrelated working changes.

Nikhil explicitly approved multiple reusable workspace Labels, non-guest member creation, default labels preserving existing Request types, and the required migration on backed-up staging only. New/Edit now share the searchable checkbox picker with colour dots, selected-first ordering and custom name/colour creation. Detail, rows, list filters and workspace search use the same catalogue and presentation. Default keys retain Bug/Improvement/New feature; the internal derived request_type preserves New feature measurement requirements. Signed review includes label keys; workspace guards and database validation prevent cross-workspace labels. Open-only creator/admin editing and the New Request gate remain intact.

Primary and guardrail metric menus now use green icons for every option and put green Add custom metric last. Removed the retired RequestTypePicker/presentation. A live save exposed a refresh/remount race: Edit now acknowledges success and closes before client refresh; redundant server revalidation was removed. The shared success toast remains authoritative.

Staging project `jznepeqghjixcrpuddym` only: verified TLS database export and decoded archive before canonical migration `0024_workspace_labels.sql`. Evidence in ignored `backups/workspace-labels-2026-10-20/`. All 13 Requests retained every original column unchanged during migration, including timestamps; defaults were backfilled without changing measurement data. RLS and revoked Data API access verified. No production operations.

Actual localhost app: created green Demo feedback, selected it with Bug/Improvement on LAN-30, saved, removed/re-added Bug, saved again, observed Changes saved toast, reloaded and reopened. Final saved labels are Improvement, Demo feedback, Bug. Read-only comparison with the pre-migration snapshot found only LAN-30 request_type (derived compatibility value) and updated_at changed among original columns; context and measurements remained identical. New Request exposes the same reusable label and multi-select; temporary selections were cleared while retaining its pre-existing draft. Both metric menus were inspected without changing saved metrics. Linear's open label flow was inspected through search/create/scope/colour, then cancelled without creating a label or issue. Dev server restarted and left running on localhost:3000.

Checks: application suite 103 files passed / 2 skipped, 1064 tests passed / 1 skipped. Full browser run: 553 passed, one older measurement-dialog visibility assertion failed at opacity zero during its opening animation. Changed that assertion to wait for visibility; all five older measurement stories then passed. Isolated local release build passed (no deployment), and its output and generated tsconfig entries were removed. Screenshots `shared-labels-final.png`, `labels-final-save.png` and `green-metric-menu.png` are in the current Codex visualization directory.

Follow-up in the same session: Nikhil rejected the spacious Labels menu and supplied Linear flow screenshots. Confirmed keeping workspace-wide labels and the separate Project pill; no Project-specific scope/storage added. Compacted the shared picker, hid the separate Search labels heading, used Add labels… as the input placeholder, retained round dots, and changed multiple selection to overlapping dots plus count in one pill. Custom creation now presents direct colour choices instead of a separate colour dropdown and submit form. Compact flow regression failed before implementation and passed afterward; the two focused story files passed six tests. Actual app compact list and colour step inspected without creating another label. The existing edit draft now contains four labels (including New feature), restored from the browser; left it intact and unsaved. Screenshot `labels-compact.png` shows that draft, not a newly saved four-label Request. Final New/Edit/composer/shared-property regression run: 85/85 passed. Final TypeScript, full lint, token/provenance and whitespace checks passed. The entire 554-test browser suite was not rerun after the compact follow-up; the full run plus corrected/focused results are distinguished above.

Updated 2026-10-18. This is the shared engineering handoff, not a new product specification. Read `AGENTS.md` and `REQUIREMENTS.md` for authority; older plans and chat completion claims are historical evidence.

## Continue here

- Checkout: `/Users/nikhilsharma/Documents/Work/Lane`.
- Consolidation branch: `codex/consolidate-sessions-2026-10-18`.
- Existing session work is checkpointed in `21fc764`; it includes the notification fix inherited from `9075791`.
- Remote main was fetched on October 18 at `0e283e6`. Its missing picker fixes are integrated without restoring the retired design-review workflow.
- Use one editing session at a time in this checkout. Before switching Claude/Codex, record the current commit, uncommitted files, remaining work and checks here. Parallel work needs isolated worktrees and an explicit integration owner.
- This consolidation is local. No push, deployment, production migration or live acceptance check is implied.

## Work preserved together

| Work                                                                                                          | Source / current record                                                                                                           |
| ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| The theme file (replaced the Supabase tokens 2026-10-22), shared icon/control enforcement and Arc adaptations | `docs/design-system/theme-file.md`; plans dated October 16 and October 18 for global tokens, shared icons and control consistency |
| Shared app/Storybook sidebar configuration and Request presentation                                           | Current shell/components and Storybook fixtures                                                                                   |
| Request detail, measurement summaries, priorities and status controls                                         | `docs/superpowers/plans/2026-10-16-request-detail-polish.md` and current components                                               |
| Creator editing of Open Requests                                                                              | `docs/superpowers/plans/2026-10-18-edit-open-request.md`                                                                          |
| Rich authenticated workspace search                                                                           | `docs/superpowers/plans/2026-10-18-rich-workspace-search.md`                                                                      |
| Design reviews retired in favor of design links                                                               | October 18 decision in `REQUIREMENTS.md`; retain historical data                                                                  |
| Add link reveals and focuses the related-link field                                                           | Current Intake form and composer regression story, captured during consolidation                                                  |
| Notification rows retained while refreshing                                                                   | Commit `9075791`                                                                                                                  |

## Reconciliation decisions

- Keep the newer design-link-only adapter when merging older Ask for review code. Do not restore review actions or the old review panel to the product.
- Keep main's shared Project-picker keyboard handling and inert closed popovers.
- Retain the existing token-based disabled opacity; remove the duplicate literal opacity rule introduced by merging main.
- Fix the integration between the shared sidebar and composer: after closing a composer opened from collapsed navigation, return focus to the visible Expand sidebar button. The old fallback only recognized Open navigation. Update the mobile regression to use the actual shared sidebar and await its reveal animation.
- Remove the obsolete source-text assertion requiring the retired review adapter to save. Existing `LegacyEntryIsLinkOnly` browser coverage and no-storage review-action tests cover the current boundary directly.
- Do not merge `codex/requests-search` (`45336b3`): its September 25 standalone toolbar and old component foundation predate the current workspace search. The branch remains recoverable; this is superseded implementation, not lost work.
- Other historical local branches are already ancestors of fetched main. Do not merge them again.
- The Claude `wt-mainfix` worktree contains a file explicitly marked TEMPORARY EXPERIMENT for bundle measurement and diagnostic stories. Preserve these separately; do not ship them. The detached `wt-base-5ef88ba` also has diagnostic stories. Neither worktree has unique commits beyond main.
- Leave historical branches/worktrees intact until the consolidated result is accepted. Their presence does not make them active development locations.

## Recovery

`backups/session-consolidation-2026-10-18/` is an ignored local recovery folder. It contains all Git refs in `all-refs.bundle`, a manifest identifying six worktrees, and each worktree's tracked patch and untracked-file archive. Environment files, dependencies and other ignored files are not copied. A second copy is at `/private/tmp/lane-consolidation-20261018/`.

## Verification and remaining work

Fresh local verification on October 18:

- Full application suite: **97 files / 1,016 tests passed**, using guarded disposable localhost `lane_test`.
- TypeScript, full ESLint, changed-file ESLint after the final focus fix, and whitespace checks passed.
- Token contract: **16 tests passed**; application CSS/icon/control audit and Arc provenance passed (70 files, 65 adaptations).
- Production build passed after the final product-code fix; 18 static pages generated. This is a local build, not deployment evidence.
- Affected browser run: 200/201 passed across composer, Intake, workspace search, detail, design links, sidebar resize, priority and token stories. The remaining mobile composer case exposed the focus integration described above. After correction, the focused composer focus/Escape/link/mobile run passed **5/5**. The whole 201-case run was not repeated after that narrow fix.
- No new live-account or hosted acceptance run was performed. Earlier plan test counts remain historical evidence.
- The mobile focus regression also passed at 390px in dark mode with reduced motion.

The only deliberately untracked file left by consolidation is `debug-storybook.log`; it is included in the recovery archive and is not product source.

Production isolation, hosted acceptance, accessibility sign-off and other launch gates remain governed by the canonical launch/cutover documents. Consolidation does not close those gates or implement the target alignment/outcome pipeline.

## Settings refresh — local October 18 increment

Nikhil approved the revised Settings plan and requested visible Coming soon placeholders. Implemented in this checkout, uncommitted: `docs/superpowers/plans/2026-10-18-settings-refresh.md`; complete Linear item disposition in `2026-10-18-linear-settings-study.md`. Authentic Arc Pro SettingsCommand palette + Lane adapter, existing Supabase tokens, Profile role auto-save/retry, existing theme control, Clerk account/security entry, Members embed, permission-filtered future settings and matching loading frame. Existing Profile/Members routes only; no migrations/new actions. Arc provenance/hashes updated.

Local build/typecheck/lint/design checks pass. UI suite: 296 tests. Settings/frame browser tests pass, with mobile/reduced-motion and tablet/desktop checks. Broader old Profile stories have one `NormalTextContrast` helper failure (requires uniform gradient); no false full-suite success claim. Full details in plan verification notes.

Storybook preview running on 6007; original 6006 server left alone. Chrome deliverable Profile preview uses fixtures; real localhost:3000 route redirects to login. Live Clerk identity/email/invite behavior remains unverified; no deployment or external changes. Pre-existing untracked `debug-storybook.log` left untouched.

Final shared-checkout caveat: after the successful build/typecheck, a concurrent edit appeared in `src/stories/existing-request-measurement.stories.tsx` (not authored by this Settings session). The final typecheck reports four unsupported `exact` options at lines 23–26 in that file only; Settings files have no reported errors. This unrelated work was left untouched.

## Settings polish and live-app handoff — October 18 follow-up

Nikhil rejected the initial visual composition and requested the actual app plus signed-in account/Members checks. Consolidated all future items (including inline Profile, preference and workspace placeholders) into one Coming soon destination, preserving search, permission filtering and legacy future-section URLs. Working navigation is Profile, Preferences, Security & access, Workspace details and Members. Replaced large production role radio cards with the existing Arc Select/Button; theme uses the shared SegmentedControl. Removed redundant labels/cards and aligned identity, role and workspace rows on the existing token scale. Legacy control presentations remain for previous stories.

Actual app opened at localhost:3000/settings/profile, redirecting to login. User sign-in was requested asynchronously; the tab reached Google's account chooser. Do not choose an account for the user or claim account/invitation verification. After sign-in: return to /settings/profile; inspect Manage account, provider security and modal focus return; inspect Members list and invitation form without sending invitations or changing privileges; check the real app at desktop/mobile and leave Settings open.

Polish verification: production build, TypeScript, ESLint, token/source checks and catalog tests passed; final mobile Settings browser suite passed 10/10. Browser control then requested a Chrome ChatGPT-extension update while attempting to close the internal inspection tab and retain the real-app handoff. Authenticated acceptance is still pending sign-in and working browser control.

## Signed-in Settings acceptance — October 18

User signed in to localhost:3000 with Member access in Lane Staging Invite Test. Verified real Profile identity; Manage account opens Clerk; Update profile exposes photo controls (name inputs are not enabled by this Clerk configuration); Add email explicitly requires verification; Security loads; both modal entry points restore focus on close. No identity/security values were saved. Invitations and role-management controls are correctly absent for this Member session, so admin invitation submission remains unverified.

Live inspection found and fixed a transparent account-modal sidebar using supported Clerk appearance elements and existing tokens. Manage security now uses the installed SDK's documented experimental start-path option to open /security directly (verified). Members' duplicated vertical organization navbar is replaced by Arc SegmentedControl for Members / Workspace settings while preserving Clerk hash routing and its permission-controlled pages. Corrected provider grid width after hiding the inner navbar; real table and search empty state verified; workspace settings accessible. No invitation sent, permissions changed, or account deleted. Actual Profile tab left open; screenshot saved in the Codex visualization directory as settings-actual-app.png. Typecheck, lint and design contract/source checks passed after these changes. Live check was desktop/light; previous mobile checks covered Lane components, not this authenticated Clerk embed.

## Historical Request measurement persistence — October 18

User authorized fixing partial measurement saves and verifying LAN-16, with production untouched. Added canonical migration `0023_request_measurement_draft.sql`: nullable JSONB draft storage, exclusive of completed `expected_impact`; no backfill or change to the completed-plan constraint. Existing Open/creator/workspace guards and signed content-review gate remain. New Intake still uses its strict measurement schema. Existing completed plans cannot be downgraded; a completed historical draft moves atomically into expected impact. Shared editor and detail loader hydrate the saved draft; untouched historical null context stays null.

Applied 0023 ONLY to allowlisted staging `jznepeqghjixcrpuddym`, after public-schema custom-format backup `backups/staging-0023/before.dump`, archive-list verification and full archive decode. SHA-256 and evidence are in that folder. Compared every Request to the pre-migration snapshot: no original fields changed by migration. Live actual-app check on LAN-16: selected Returning users / Web, clicked Save changes, saw Changes saved, fully reloaded, reopened Edit Request and confirmed persistence with Metric/dates/source blank. Read-only comparison to backup confirms original Request fields unchanged except LAN-16's save timestamp; every other Request unchanged. No dummy measurements, resets, production access, deployment or push.

Fresh checks: 51 tests across edit actions, Request schema, editor adapter and Intake impact actions passed; TypeScript, changed-file ESLint and git diff --check passed. Regression first failed on missing metric, and preservation regression first failed on null-to-empty-string rewriting; both now pass. Live screenshot: `artifacts/request-detail/lan-16-scope-persisted.png`. App left on reopened LAN-16 editor. No full application suite or production build rerun for this increment. Existing uncommitted Settings/shared-editor work remains preserved.

## Settings composition correction — October 18

Nikhil rejected the fragmented page composition. Re-read the licensed Arc SettingsCommand source from MCP and replaced the adapter's discrete sparse panels with its bounded frame, full-width header/search, icon navigation, continuously scrolling sections and common row grid. Supabase token mappings remain authoritative. Both existing routes render the same full composition; Members starts at its section. All future settings remain in one Coming soon section with subordinate group headings. The embedded OrganizationProfile and custom provider tabs were removed; shared action rows open Clerk's supported organization modal at members/general. Account and security retain provider modals. Role/theme keep real immediate saves rather than the block's simulated or atomic save demo.

Fresh verification: production build, TypeScript, changed-file ESLint, design/token/provenance checks and diff whitespace check passed. Settings interaction tests passed 10/10 desktop and 10/10 at 390px dark/reduced motion. No membership, invitation, identity, database or production mutations. Dev app remains listening on port 3000.

Visual acceptance is NOT complete: the browser tool rejected local URL access under its URL policy in this session, explicitly prohibiting alternate-surface workarounds. Do not bypass that denial through another browser or screenshot mechanism. No fresh actual-app screenshot or live signed-in check of the new organization modal entry points was performed. Earlier signed-in findings above apply to the previous embedded composition, not this revision. User can refresh the existing settings tab to review; live account/Members recheck remains pending permitted browser access.

## All older Requests audit and full suites — October 18

Read-only snapshot of the 16 older Requests in LAN-16's staging workspace: 3 legacy metric, 2 verified-result, 10 without measurement, 1 partial (LAN-16). `src/test/older-request-snapshot.test.ts` is an opt-in audit accepting `LANE_REQUEST_AUDIT_SNAPSHOT`; it copies only into guarded localhost `lane_test`, preserving original Project links and content. It checks unchanged editor roundtrips, missing values staying blank, actual server-action save/reopen, Audience/Platform edits and original measurement preservation. Non-Open copies first reject editing, then only disposable local copies are opened to test format compatibility. Real permissions and statuses were not changed. All 16 cases passed. A second read confirms all 16 staging rows remain exactly unchanged during this audit. No production access, migration, deployment, reset or dummy-data rewrite.

Full application run including the audit: **100 files / 1,050 tests passed**. Full TypeScript, ESLint, token/provenance checks and diff whitespace passed. Corrected two obsolete Settings loading tests to check the approved Settings frame's heading, back navigation and loading announcement instead of requiring the retired app page strip; retained coverage of every loading route. Renamed backup evidence script to `.cjs.txt` so it remains evidence rather than lintable product code. Snapshot audit safely skips without an explicit snapshot path.

Full Storybook run: **48 files, 511 passed / 28 failed (7 files)**. All 5 existing-request-measurement cases and all 19 measurement-plan cases passed. Remaining failures: navigation/Profile Selected (1), linear-primitives/Selected, Separate Selections, Toolbar Menus (3), sidebar-resize (12), sidebar-peek (7), profile/Normal Text Contrast (1), request-picker-avatar/Assigned, Unassigned, With Photo (3), auth-arc/Members Loading State (1). These remain unresolved; do not claim the complete browser suite is green. Sidebar failures report absent Workspace sidebar/Resize sidebar, avatar cases report alignment mismatch. An initial browser run stalled and was interrupted; the verbose rerun completed in 442 seconds. Hosted Clerk/provider E2E and production build were not run in this audit.

Private audit snapshot, app test log, individual audit log and full browser log: ignored `backups/older-request-audit-2026-10-18/`. No older Request content is embedded in tracked tests. Existing unrelated Settings and shared-editor changes preserved.

## Authorized actual-app Settings inspection — October 18

User explicitly authorized in-app-browser interaction with localhost:3000, including account/Members dialogs, without saves/invitations. Access succeeded. Inspected signed-in dark-mode Profile and Clerk dialogs. Account photo editor opens; name editing is not exposed by Clerk configuration. Add email states verification is required; no email entered/submitted. Close restores focus to Manage account. Manage security opens Security directly with password/device options. Members opens the two-person list; keyboard search gives No members to display; cleared search. Member session correctly exposes no invitations or role-editing actions.

Found and corrected a real workspace entry bug: `/organization-general` is not the default OrganizationProfile modal's General path and opened an empty body. Removed that experimental startPath for Manage workspace. Reopened through the actual button and verified General, workspace profile and Leave organization render. No account, membership, theme or role values changed; no invites sent.

Compared current licensed Arc MCP source with rendered CSS: 208px nav, 56px header, 620px section measure and 20px section inset match source structure. Rendered frame surface/foreground resolve to the exact `--sb-surface-100`/`--sb-foreground`; Geist is active. Font size 14px and surface radius 10.6667px are Lane token adaptations, not Arc's literal 13px/16px. Actual 390px page stacks controls with horizontal section nav; member modal fits 358px within 390px document, but its table's right columns are offscreen. Clerk action links remain visually dim in dark mode, and provider dialogs retain Clerk composition. Do not call these full visual parity or accessibility sign-off. Light mode was not toggled because user prohibited saving changes, including browser theme preference.

Restored normal viewport and left actual Profile open. Screenshot: `/Users/nikhilsharma/.codex/visualizations/2026/10/18/01a14dde-f7a5-7fe3-89b0-5317da4bdeba/settings-verified-app.png`. Admin invitation flow and data persistence were not tested under the user's read-only constraint. Earlier browser access blocker is resolved for the authorized in-app browser scope.

## Clerk dialog readability and mobile table — October 18

User authorized fixing dim links and the mobile Members table, with no account saves or invitations. Added scoped Clerk appearance CSS: navbar actions, profile actions and tabs use the shared foreground text token, keeping primary button fill tokens unchanged. On <=480px, organization-member tables use fixed columns, token-based compact cell padding, wrapping identities/email and preserved User/Joined/Role/Actions columns. No Clerk internal generated class selectors, data/permission changes or hidden columns.

Verified in the actual authorized in-app browser: Add email action computed color matches --foreground; account and organization navigation/actions are readable in dark mode. At 390px the Members table measures 304px with scrollWidth 304px inside a 312px container; document width equals viewport. Full dates, names, roles and Actions header fit. Desktop retains auto table layout and all columns at 590px. Current Member has no action controls; admin action-menu behavior remains unverified. No account/theme/role changes saved or invitations sent. Typecheck, scoped ESLint, token/provenance checks and git diff --check passed. Screenshots in the Codex visualization directory: settings-members-mobile-fixed.png and settings-account-links-fixed.png. Normal viewport restored.

## Light-mode actual-app verification — October 18

Checked actual signed-in Settings plus Account, Security, Members and General workspace dialogs in light mode, desktop and 390x844. Main surface and foreground exactly resolve to Supabase light tokens; Geist remains active. Link colors match foreground. Mobile member table remains 304px scrollWidth/width inside 312px container, document 390px, preserving all four columns.

Found Clerk's Primary badge was generated at approximately 5% alpha. Added a supported badge appearance override using text-secondary, surface-muted and border tokens. Verified Primary in light and dark resolves exactly to text-secondary; You/This device/count badges also use the mapping. No token values changed. Light desktop Account and mobile Members screenshots saved as settings-account-light-desktop.png and settings-members-light-mobile.png in the session visualization directory. Restored original dark preference and normal viewport; left Profile open. No account data saved, no invites sent, no security actions performed. Admin-only controls remain outside this Member-session verification.

## Remaining 28 browser failures resolved — October 18

Authorized scope: fix the remaining browser failures, use shared components, preserve saved Request values and leave production untouched. Reproduced six representative failures before fixes. Most failures were obsolete fixtures: Settings no longer contains the workspace sidebar, loading needs the production main landmark, and row/panel geometry must follow current shared tokens. Sidebar resize/peek fixtures now use Request detail; ProfileSelected renders the real SettingsCommandAdapter. Selected and separated rows retain distinct joined/rounded behavior; filter panels assert shared Popover material. Profile contrast now checks the gradient stops rather than rejecting every nonuniform gradient; the 4.5:1 assertions remain.

One product correction: Request avatars and small badges now share the same calculated height token in lane-arc-theme.css, accounting for the existing text line-height, icon, padding and borders. Preserved the deliberate badge line-height that protects descenders. No parallel controls, Request data edits, gate changes, migrations, staging writes or production operations. Existing shared-editor and unrelated Settings work preserved.

Fresh final verification: full Storybook Chromium suite **48 files / 539 tests passed, zero failures** (464.50s); full application suite **100 files / 1,050 tests passed** including all 16 older-Request snapshot cases in guarded local lane_test. Targeted 390px dark/reduced-motion run **10 passed** (68 intentionally filtered out). TypeScript, full ESLint, token/provenance checks and git diff whitespace passed. Isolated local production-mode build passed; temporary build directory and generated configuration references removed afterward, then typecheck rerun successfully. Hosted Clerk E2E and production deployment were not run. Logs are in ignored backups/browser-failure-fixes-2026-10-18/. A focused run was interrupted after a test helper mutated the DOM inside waitFor; moved token resolution outside the retry callback and confirmed Selected passes before the full green run.

## Settings full-page layout correction — October 18

Nikhil rejected the centered bounded frame: Vercel layout, Arc behavior, existing tokens is the requested split. Removed desktop frame max width, auto margins, viewport inset, outer border and rounding. Settings now fills the app viewport with edge-aligned sidebar/header; internal readable section measure, Arc navigation/search behavior and token mapping remain. Actual in-app browser verified frame x=0/y=0 and width/height equal viewport (962x918). Screenshot settings-full-page.png in the session visualization directory. No account data or invitations changed. This supersedes earlier approval assumptions about Arc's bounded demo container.

## Separate Settings destinations — October 18

Nikhil explicitly rejected the continuous all-settings scroll page. Each sidebar item now shows only its matching panel in the full-page frame; Coming soon remains one consolidated destination. Removed scroll-spy selection and derive selection from the existing section URL, with browser Back support. Panels stay mounted but hidden so navigating cannot discard pending role-save feedback. Arc palette/selection motion, permission filtering and existing token CSS remain. No new routes or saved account changes.

Actual-app verification: Profile, Preferences and Members show only their own content; browser Back returns from Members to Preferences; searching Role opens Profile and focuses Developer control without changing it. At 390px only Preferences is visible after navigation, document width equals viewport. Restored desktop and left Profile open. Focused Settings/auto-save suite 11/11 passed; TypeScript, scoped ESLint and whitespace checks passed. Screenshot settings-separate-sections.png in session visualization directory. Supersedes earlier continuous-page composition notes.

## Vercel settings reference and card layout — October 18

User explicitly authorized read-only inspection of signed-in Vercel settings. Inspected team General and Account Settings in Chrome (a fresh tab resolved the original unresponsive tab). Observed full-page shell, centered main content column, individually bordered filled cards, separated help/action footers and visibly disabled inputs/buttons. No Vercel data or preferences changed.

Applied that structure through shared SettingsCard composition, retaining Arc controls, command search, keyboard navigation and Supabase tokens. Each sidebar destination still displays only its own panel. Account, role, appearance, security and organization cards now share body/footer geometry. Coming soon stays consolidated with disabled Arc buttons. Role/theme retain immediate persistence; account/organization management stays Clerk-owned. Fixed search focus to skip disabled controls including those with tabindex, focusing their setting row instead.

Fresh verification: focused Settings/auto-save tests 11/11 desktop and 11/11 at 390px dark/reduced motion; TypeScript, scoped ESLint, design/token/provenance and whitespace checks passed. Actual app: 1440px layout has equal 156px gutters around 920px content; mobile dark Coming soon and light Profile fit without document overflow. Role menu opened/closed without a selection. New Manage account and Manage members footer actions opened the real signed-in Clerk dialogs. No account changes saved, no invites or membership actions. Restored dark mode and normal viewport, left Profile open. Admin-only actions and persistence were not exercised; no production build rerun for this increment.

Screenshots: settings-vercel-layout-desktop.png and settings-vercel-layout-mobile-light.png in the current Codex visualization directory. This supersedes earlier bounded-frame, continuous-scroller and 620px-column composition notes.

## Settings theme and viewport audit — October 18

Inspected the actual signed-in app in 40 combinations: six Settings destinations plus Account, Security, Members and General Clerk dialogs, each in light/dark at desktop 962x918 and mobile 390x844. All four matrix groups have no document horizontal overflow. Members table width/scrollWidth equals 590px desktop and 304px mobile; all four columns remain present. Settings destinations retain shared card bodies/footers and one active panel; Coming soon has 19 genuinely disabled controls for this Member session. Clerk retains provider-owned dialog composition, with shared surface, text and Geist mappings.

Also opened Update profile and Add email forms without edits/submission in both themes and sizes. Found Cancel used Clerk's primary fill color as text (dark lab(36.037 -36.3231 16.4209)), making it dim. Mapped supported formButtonReset to the existing foreground action class. Live post-fix computed color matches foreground in dark and light; disabled Save/Add remain disabled. No account saves, invites, credentials, membership or destructive actions; no production operations. Restored dark and normal viewport and left Profile open. Admin-only invitation/permission controls were unavailable and are not verified. Security mutation/confirmation flows were not invoked.

Fresh TypeScript, scoped ESLint, token contract (16 tests), Arc provenance and whitespace checks passed. No new automated test added for the one-line appearance mapping; verified against real provider forms. No full suite or production build rerun. Evidence: settings-theme-audit.json and settings-clerk-{dark,light}-mobile-audit.png in this session's Codex visualization directory.

## Shared New/Edit Request editor — October 18

Authorized: use one editor and features for New and Edit, preserve saved values and historical measurement blanks, retain New's gate and Open-only editing, verify LAN-16; no production changes. `intake-form.tsx` now exports the shared RequestEditor; EditRequestForm is a thin adapter to the existing guarded edit save. Both modes share property controls, title/description, measurement fields, link popup, attachment queue, review presentation and upload recovery. Edit drafts are scoped per Request and tied to their base snapshot. Unchanged source text saves directly; changed source uses the existing triage flow. Edit review tokens are bound to the existing owned Open Request and cannot create a new Request. New retains required measurement and signed-review creation validation; rate limits are unchanged.

Removed the separate Edit layout and unused legacy ExpectedImpactDisclosure/ExpectedImpactFields layouts. Restored older New drafts also use MeasurementPlanFields. Adapters retain custom names/units, zero baselines, sources, original review windows and pending guardrail cancellation snapshots; absent values are not invented. Normalized state comparison keeps an unfinished custom metric selection from resetting during form parsing. Updated browser coverage to assert shared controls and preserved recovery rather than retired disclosure UI. The Settings Profile navigation test now expects the implementation's aria-current="page"; no Settings product change in this increment.

Actual app: LAN-16 was In Progress. Nikhil explicitly authorized temporarily returning it to Open and restoring the status. A tightly scoped staging-only status update used the allowlisted Lane Staging project and original row snapshot. In the actual localhost app, changed Audience from Returning users to New users, saved, reloaded and reopened to verify persistence. Then restored Returning users, saved, reloaded and reopened again. Platform stayed Web; missing metric, numeric values, evidence source and measurement dates stayed blank. Restored In Progress and compared complete before/after rows: only updated_at differs, including unchanged assignee, expected_impact and measurement_draft. Left the actual app on LAN-16 detail; Open-only editing correctly hides its editor again. No live AI call or file upload was needed for this verification; those paths were covered by local/mocked tests.

Fresh final verification: application suite 100 files / 1054 tests (includes 16 older staging snapshots as local lane_test fixtures); full browser suite 49 files / 545 tests; targeted 390px dark/reduced-motion browser checks 9 passed; TypeScript, full ESLint, token/provenance checks, local isolated Next build and git diff --check passed. Generated isolated build output and its tsconfig entries were removed. Evidence logs and before/after snapshots are in ignored backups/shared-request-editor-2026-10-18/. Screenshot of the reopened editor during the temporarily Open verification: /Users/nikhilsharma/.codex/visualizations/2026/10/18/01a14d6c-7593-7360-84d3-7d627d5546ac/lan16-shared-editor-verified.png. No migrations, deployments, commits, pushes or production operations in this increment. Preserve unrelated dirty Settings work.

## Settings groups and workspace placement — October 18

Implemented explicitly approved scope: Personal/Workspace/More sidebar groups preserving Arc selection and search; split Clerk workspace management from members and render it only under Workspace details on both Settings routes. Provider-derived membership explains admin/member capabilities and separates PM/Designer/Developer profile labels from access authority. Billing and Integrations are separate disabled groups inside Coming soon, discoverable by members as well as admins; guests retain existing workspace exclusions. No new routes, permissions or persistence.

Verified actual signed-in Member session: moved Manage workspace opens Clerk General, Manage members opens the two-person list, Billing/Integrations remain disabled. Desktop dark and 390px mobile dark/light layouts inspected; mobile document width equals 390px. Restored dark/normal viewport and left Workspace details open. No account changes or invitations. Focused Settings stories 8/8 passed; TypeScript, scoped ESLint, token/provenance and whitespace checks passed. Initial browser test runner was blocked from binding localhost by sandbox; authorized escalation rerun passed. No full suite or production build rerun.

## Settings reference follow-through — October 18

User authorized remaining recommendations, Clerk's existing leave flow and connected-account cleanup. User subsequently explicitly deferred Last seen after being asked whether account-wide or workspace-specific activity was intended. No activity tracking or column was added.

Added AI data-use disclosure within Security & access, verified against intake/actions.ts and lib/ai/triage.ts: the check sends title/description to Anthropic Claude Haiku 4.5; attachments/comments/structured impact fields are not in that call, but text entered into the submitted fields is included. No unsupported provider retention/training claims or privacy switches. Added existing Clerk organization ID with Arc Copy button and inline success/failure feedback under Workspace details. Added live Connected accounts card opening Clerk Profile; renamed future external connections to Personal integrations. Removed the duplicate leave-workspace placeholder, made search point to live workspace management, and explained Clerk's Leave organization entry without executing it. Notification placeholder now states future Request-event/channel scope and current unavailability. Adjusted shared sibling spacing for adjacent wrapped cards.

Verified actual app: copy action reports Workspace ID copied; connected-account action opens real Clerk connections; Manage workspace exposes Leave organization without activation; Coming soon contains Personal integrations and no future Leave workspace. Desktop dark and 390px dark/light new content inspected, no document overflow. Original dark/normal viewport restored. Current Member cannot expose admin-only invitation controls; their lifecycle remains provider-owned and unverified in this session. No account saves/invites, AI calls, migrations, new routes or production changes. TypeScript, scoped lint, token/provenance checks, 8 focused Settings stories and whitespace check passed; no full suite/build rerun.

## Staging Request reset and creator/admin editing — October 18

User explicitly authorized deleting all Requests first, then repopulating Open, In Progress and closed (existing Done). Scope was the current Lane Staging Invite Test workspace only. Verified full public-schema dump and decoded archive before deletion; evidence is in ignored backups/request-reset-2026-10-18/. Deleted 17 Requests and 8 linked comments; no attachments existed. Committed deletion separately and verified the empty state in the actual app before inserting 12 explicitly labelled synthetic fixtures, four per status, LAN-18 through LAN-29. Projects, members and settings preserved. All dummy Requests belong to the current staging creator. Production untouched; no migrations or deployments.

Open Request editing now permits the creator or Clerk workspace admin; other members cannot edit. Server save/review/priority guards and visible controls share that rule; profile labels grant no permission. In Progress/Done remain uneditable per the earlier explicit decision. New/Edit use the complete shared editor; New Request validation, AI gate and rate limits remain intact. Admin edit drafts are scoped to the current administrator, not the original creator.

Actual app: edited LAN-18 target from 75 to 76 and guardrail limit from 5 to 6, saved, reloaded and reopened; both persisted while other values remained unchanged. Left those intentional demo edits saved. Board verified with four Requests in each status and left visible. Screenshots staging-requests-empty.png, dummy-request-editor-verified.png and staging-dummy-requests-board.png are in the current Codex visualization directory. Final read-only staging check confirms 12 Requests, zero comments/attachments.

Verification: full app suite 101 files / 1060 tests passed with reset fixtures and prior older-Request snapshots. Focused detail/editor/keyboard browser run 57 passed; after adding admin draft isolation, all six shared-editor browser tests passed. TypeScript, full ESLint, token/provenance checks and whitespace checks passed. Full browser suite and production build were not rerun for this increment. Preserved unrelated dirty Settings work.

## Request save toast and direct related link — October 18

User authorized shared success toast, removal of Supporting details disclosure, direct saved link and explicit remove/replace while editing. EditRequest now uses existing Arc toast stack instead of persistent inline status text. Non-Figma related link renders directly after description; historical context fields remain visible as their existing labelled definition list. Figma design links retain their existing design-link surface. Shared New/Edit link popover adds Remove link, clearing the draft only until Save changes. Permissions, AI gate and saved context unchanged.

Actual localhost/staging LAN-18 verification: removed original example.com link, saved, observed shared Success: Changes saved toast; reloaded and reopened to confirm blank field. Added original URL again, saved, reloaded/reopened and confirmed URL plus Remove link control. Existing title, description and measurement values (58/76, guardrail 6/8, All users, Web,14days) preserved. Screenshot request-link-toast-fixed.png in current visualization directory shows direct link and bottom toast. No production changes. Regression test failed before Remove link implementation, then 42 detail/shared-editor browser tests passed; typecheck, full lint, design/token/provenance checks and whitespace check passed. Full app suite/build not rerun for this small increment.

## New Settings sections four-way browser recheck — October 18

Read-only actual-app audit of Profile/Connected accounts, Workspace details/leave, and Security & access/AI data use in desktop 839x918 and mobile 390x844, dark/light. Twenty captured combinations: three page sections plus connected-account dialog and leave confirmation in each mode. No horizontal document overflow. Computed section and Clerk dialog surfaces/text match in each theme, Geist is active, Cancel resolves to foreground. No new styling defects found; no product edits required.

Confirmed from installed Clerk source before opening the Leave organization action that it opens a separate confirmation form. Inspected that form in all four combinations without entering text: final Leave organization button remains disabled, Cancel returns to General, and modal closing preserves workspace membership. Connected accounts opens Clerk Profile showing the existing Google connection; closing returns focus to Manage connected accounts. No connection added/removed, no account data saved, no invitations, no AI request, no workspace departure. Restored original dark/normal viewport and left AI data use visible. Mutation outcomes and admin-only controls were not exercised. Evidence settings-new-sections-audit.json and settings-leave-audit-mobile.png in current visualization directory. This was browser verification only; no code test suite rerun.

## App save-feedback audit and New/Edit link coverage — October 18

Audited Lane-owned save success messages across app/components. Converted ProfileRoleForm's Role updated inline alert and RequestCurrentValues' success alert to the existing useToastStack API; preserved errors, retry, pending announcements and readiness feedback. Request edit and creation already use the shared toast, and Done/Undo lifecycle feedback uses the same stack. Copy feedback, loading announcements and upload recovery instructions are not save-success replacements. Clerk-owned account flows were not modified.

Added shared-editor browser coverage for New URL add/replace/remove with draft persistence, Edit removal payload with historical context retained, and New replacement/removal through review and Create Request using the existing signed-token boundary. No gate, permissions, storage schema or data changes. Storybook fixtures mount the actual shared ToastStack so Profile/current-value successes are verified in the Messages region.

Fresh verification: 38 affected Settings/Profile/current-values/editor browser tests passed; final expanded editor plus intake review-recovery run 17 passed (overlaps earlier editor coverage). Typecheck, full ESLint, design/token/provenance and whitespace checks passed. No full app suite/build or fresh actual-app mutation in this increment; previous LAN-18 actual save/reopen link verification remains recorded above. Production untouched.

## Error monitoring (GlitchTip) — October 19 increment

Claude session, uncommitted in this checkout. Launch plan decision 13 default (error monitoring, free tier) implemented with GlitchTip (Sentry protocol) via `@sentry/nextjs` 11.8.0. Runbook: `docs/operations/error-monitoring.md`.

Files: `package.json` / `pnpm-lock.yaml` (dependency), `pnpm-workspace.yaml` (`@sentry/cli` build script disabled; no source-map upload), `src/instrumentation.ts` (server init for Node and Edge plus Next's `onRequestError`), `src/lib/error-reporting.ts` + test (shared options; SDK v11 `dataCollection` set to collect no user info, cookies, bodies, query params, AI text, DB data or local variables; `scrubEvent` as `beforeSend`), `src/lib/report-client-error.ts` (browser SDK imported on demand from `src/app/error.tsx` and `src/app/global-error.tsx` only), `src/lib/security-headers.ts` + test (DSN origin joins `connect-src` when set), `next.config.ts` (passes the DSN to the CSP), `src/lib/env.ts` + test (production boot warns without `NEXT_PUBLIC_SENTRY_DSN`), `.env.example`.

Verification (local only): the three touched vitest files pass (34 tests); `pnpm typecheck` and ESLint report nothing in these files (the pre-existing `src/stories/request-composer.stories.tsx` `exact` error from another session remains and still fails `next build`'s type step). A production build into `.next-audit` with `typescript.ignoreBuildErrors` set only for that run (reverted) compiled; the Sentry browser SDK sits in one 179 KB gzip chunk on no route's first load, and the first-load chunks hold only the small reporter in the error boundaries. `bundle:check` against main's baseline reports every route over budget, driven by the other uncommitted Settings/Intake work in this checkout, not by this change; re-baseline when that work lands.

Live check: the DSN is in `.env.local` (ignored file). One test event sent from a Node script through `@sentry/nextjs` with Lane's exact options arrived in GlitchTip as issue "Lane GlitchTip wiring test (safe to resolve)", environment `development`, no user block. That proves the DSN, the network path and GlitchTip's acceptance of SDK v11 envelopes; the in-app `onRequestError` path has not been exercised against a running Lane (it needs a signed-in session that throws).

Vercel: `NEXT_PUBLIC_SENTRY_DSN` was added on 2026-10-19 through the dashboard (Nikhil signed in; the Vercel MCP connector's token was refused for the team scope with 403, and no Vercel CLI is installed) to `lane-staging` and `lane`, type Config, targets Production and Preview. It takes effect on each project's next deployment; no redeploy was triggered. GlitchTip also offers a Security Endpoint for CSP reports, which `src/lib/security-headers.ts` still lacks before the policy can move off Report-Only.

## Dropdown spacing audit — October 20

User requested an app-wide padding/checkmark audit plus Labels divider, round Project dots, and matching Add Project/Add link forms. Shared menu tokens now drive Select, DropdownMenu/context menus, FilterMenu, UserMenu and Request picker rows (4px panel inset, 8px horizontal content inset, 28px row). Labels retains right-hand plain selected ticks and unchecked hover/focus hints. Added a real header wrapper/divider below Add labels. ProjectMarker dots cannot flex-shrink under long names. Add Project and Add link consume one form-panel/action layout (320px width, 16px inset); menu spacing no longer leaks into Project creation. Generic picker helper selection indicators now trail the label. Arc adaptations documented and hashes refreshed.

Actual localhost/staging browser: inspected New and Edit labels, Project menus, Add Project/Add link forms, and New primary Metric menu. Computed both forms at 320px/16px; all Project dots 8x8 even on the long name; labels and metric panel inset 4px; standard metric rows 28px with 8px content inset. Verified Labels divider visually, selected right-hand ticks in Edit and idle unchecked rows without boxes in New. Existing unsaved drafts preserved, no Request/project/label saves or AI calls. Screenshots dropdown-edit-verified.png, dropdown-new-verified.png and project-form-consistent.png in current Codex visualization directory. User/browser closed New during inspection; no saved values changed. Production untouched; no migration, commit or deployment.

Fresh checks: 112 browser tests across composer/editor/measurement/label/property stories passed; 23 account/filter/context-menu browser tests passed. Final focused run 6 passed after changing dot equality to a 0.01px tolerance for animation rounding (original strict equality differed by 0.00003px). TypeScript, full ESLint, design/token/provenance and whitespace checks passed. Full application suite/build not rerun. Preserve unrelated dirty work, including Request badge and guardrail changes by another editing session.

## Editor Labels pill correction — October 20

User rejected the small display badge being used as the New/Edit Labels trigger. Restored the shared secondary small Arc Button, matching Project/Priority/Add link, with the stable LabelSelection child and overlapping dots/count retained. Display-only list/detail LabelBadge styling and dropdown fixes remain intact. Actual localhost New Request inspected: Labels is 14px text and normal control height, no nested badge; user draft preserved. Screenshot labels-editor-pill-restored.png. Updated shared-tag story to distinguish display badges from editor controls. Production untouched.

## New Project flicker / composer dismissal — October 20

Reproduced in actual app: New Project briefly renders the naming input, then closes the entire New Request dialog. Temporary logging proved Radix deferred pointerDownOutside fires on a disconnected BUTTON after the menu row is replaced, making closest(data-lane-request-property-popover) false. Removed all diagnostics. Shared picker capture now records the original native pointer event in a WeakSet; NewRequestProvider's outside-interaction guard recognizes that origin even after target removal. No timeout or global dismissal bypass. Genuine outside presses retain existing behavior.

Actual localhost verified opening, typing a temporary Project name, Cancel back to menu, and reopening; no Project or Request saved, original Request draft preserved. Native browser click now used in NewProjectFromPicker regression, exercising the deferred handler; four focused creation/cancel/failure tests passed, TypeScript/lint/whitespace passed. Other session continued measurement UI changes and triggered a dev refresh during verification; preserved all unrelated work. Production untouched. Screenshot new-project-stays-open.png in current visualization directory.

## Consolidate uncommitted work onto main — October 20

Nikhil requested all uncommitted Lane work be pushed to main. Local changes were committed as `e1db295`, then merged with origin/main `0931509` (26 newer commits). Conflict resolution preserves the shared New/Edit editor and Labels alongside render-free draft persistence, memoized measurement editing, lazy date loading and the notification changes. Edit-mode submit wording watches whether original text is unchanged; Labels remain subscribed. Visual checks retain shared token geometry and gradient-aware contrast helpers.

Fresh merged verification: 1,131 application tests passed (one skipped; two files skipped); 142 browser tests passed across composer, shared editor, measurement, Linear primitives and Profile; isolated `.next-audit` production build including TypeScript passed; lint, token/provenance and merge whitespace checks passed. Lint explicitly excludes ignored `.claude/**` worktrees and the unrelated `Building-AI-Agents-for-Finance/**` reference clone because the default invocation traverses their generated files. The reference clone and generated `debug-storybook.log` remain local and are excluded from the commit. No hosted database migrations were run during this consolidation; deployment/runtime status is not verified by these checks.
