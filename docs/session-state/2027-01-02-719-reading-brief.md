# January 2: the reading column's brief, one meta line, one Goal, the PRD by its domain and prose at the measure (#719), built; its branch is pushed

Issue [#719](https://github.com/Nikhilsharma-lab/Lane/issues/719), the fourth build ticket of spec
[#715](https://github.com/Nikhilsharma-lab/Lane/issues/715), after #718. Branch `feat/719-reading-brief`, cut from the
integration branch `feat/715-requests-polish` at `cdabd9e7`, with #717 (`65488b10`) merged in, in an agent worktree;
it merges into the integration branch, not `main`. Notes, run scripts, suite logs and walk screenshots:
`~/Documents/Work/lane-build-notes/715/719/`.

- **Built:**
  - **The meta line** (`DetailMetaLine` in `detail-properties.tsx`) replaces the state line and its "Conversation
    (n)": the stage ("Closed without a result" included; Measuring reads "Measuring until 1 Nov · due in 3 days",
    "due today" or "overdue 2 days", the overdue words in the warning ink), "‹n› comments" only when there are
    comments (the Conversation's jump and #700's touch target, until #721 moves the comments), and "Follow-up of
    LAN-n ‹title›" as a link at every width, from the side panel's read. Below the dock or folded, the stage is
    today's Status control with Priority beside it (the countdown words after Status); docked it is text. The peek
    panel's due tag stays until #720. The bar's lines read under the meta line on phones.
  - **The "Can’t pick up yet" Alert is gone** (`PickupBlockedAlert`, #591). The bar says what pickup waits on; the
    PRD section says "Needed before this can be picked up." and the Goal "Current value: required before pickup".
  - **The Goal in one shape** (`ExpectedImpactSummary`; `MeasurementPlanSummary` folded into it, Intake's review
    uses it too): "Goal" once, "‹metric› · ‹goal›" at the body's size (or a check's or an older goal's own words),
    the current value's line when missing or new, a quiet line per guardrail, one small line for Audience ·
    Platform · window (older goals add Data and Check in; decision 7). A check's How to check and It passes when are
    prose. Once Closed, the Result sits beside the goal from the saved closure, guardrails add "· held at" or "·
    breached at", and What we learned follows; a no-result closure shows "Closed without a result: ‹reason›" and its
    written reason. Decision 6: evidence, windows and Corrections stay in the Journey until #721.
  - **PRD:** the link shows its domain only; the whole address is its name and its Arc `Tooltip`. The reuse offer
    reads "Use LAN-3’s PRD" on the page and in Edit Request (`parentPrdColumn` adds the Original Request's
    `requestNumber`: a column of the existing read, no migration).
  - **Reviewers** lose `OPTIONAL_LINE` and "No reviewers yet."; an empty **Iterations** is one line (heading and
    Link a Request), and both placeholders hold the new heights.
  - **The prose measure:** Problem, Original Request, Suggested change, the record's answers, the Goal's written
    parts, the No measurable impact reason, comment bodies (through `CommentThread`'s `className`, no Arc change) and
    Activity rows' written reasons stop at `--lane-prose-width`. The page and preview skeletons hold the meta line.
  - **Finish the goal** (#718) now keeps the measurement plan focused past the dialog's and the form's own first
    focus, which landed after it on this run (`request-strip-pickup.spec.ts` caught it).
- **Tests:** `request-brief-first-render.test.ts` (UI config, red on the base): the meta line by stage (no count at
  zero, the countdown, Follow-up of), Status and Priority below the dock by role, no Alert, the Goal's one shape with
  the Result and guardrails once Closed, the no-result reason. `request-prd-section`, `request-prd-reuse`,
  `same-problem-view`, `request-page-first-render` and `request-page-bar` follow the column.
  `e2e/request-prose-measure.spec.ts` (new) measures a Problem line at 1440 and the preview's column. The strip-pickup,
  PRD pickup and reuse, outcome, inbox layout, touch targets, lifecycle, same-problem specs follow; the layout spec's
  phone slot test moved to `request-page-phone-slot.spec.ts` (token budget).
- **Gates run** (after merging #717): typecheck, lint, `biome ci`, `design:check`, `build` and `bundle:check` pass.
  The unit suite: 5,336 pass, 1 fails, `request-timeline-model-steps.test.ts` "renders a moment on the server as the
  zone-free day", which fails on the base too since the year turned (it expects "1 Oct" for a 2026 date). The CI e2e
  set passes 24 of 24 on the production build. The changed specs pass on the production build (strip-pickup,
  prose-measure 3 times each), except `one-voice.spec.ts`'s Impact step ("Goal set, not measured yet" matches twice
  on My work), which this diff doesn't touch; its Request page steps pass.
- **Walked** as Ada (Admin), Mina (Member) and Vera (Viewer), light and dark, at 390, 768, 1024 and 1440, reduced
  motion on, over Open ready, Open blocked, a follow-up, In progress, Done, Measuring, overdue and Closed with a
  result (192 screenshots in `walk/`, no sideways scroll), by keyboard (Tab reaches Status, Priority, the comment
  count and the PRD link below the dock; docked, the count first), the PRD tooltip, the list's and the Inbox's
  previews at 1440.
- **Calls made while building (for Nikhil):**
  - The overdue countdown keeps the stage: "Measuring until 31 Dec · overdue 2 days" (the prototype said "Result
    overdue 2 days").
  - Below the dock the countdown words follow the Status control, so both forms read "Measuring until …".
  - "1 comment" in the singular; the count jumps to the Conversation until #721 makes it the Activity heading.
  - The Goal says a missing current value as "Current value: required before pickup", the one place left that says
    why a plan-blocked pickup waits.
  - The Result sits beside the goal in a wrapping row, labelled "Result"; it reads the closing value, as the Journey
    does, and Corrections stay listed in the Journey.
  - The reuse offer's new words apply in Edit Request too (one `originalPrdOffer`).
  - After pickup an empty Reviewers list still reads "No reviewers."; a Viewer on an Open Request with none sees the
    heading alone. Iterations with history but no group keep "Not linked as Same problem now." and the history fold.
- **Not done:** a physical phone, WebKit, VoiceOver itself, the Inbox preview below 1280 (it opens the page there), the
  Lane Staging check after merge. The first walk's rows stay in this checkout's local database (a comment held the
  clean-up back); the next reset clears them.
- **Next:** review, merge into `feat/715-requests-polish`, then #720 (the side panel).
