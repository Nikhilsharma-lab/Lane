# January 2: the reading column tells one story, Activity oldest first with your step and the comment box at its foot (#721), built; its branch is pushed

Issue [#721](https://github.com/Nikhilsharma-lab/Lane/issues/721), the sixth and last build ticket of spec
[#715](https://github.com/Nikhilsharma-lab/Lane/issues/715), after #720. Branch `feat/721-activity-stream`, cut from
the integration branch `feat/715-requests-polish` at `1491161b`, in an agent worktree; it merges into the integration
branch, not `main`. Notes, run scripts, suite logs and walk screenshots: `~/Documents/Work/lane-build-notes/715/721/`.

- **Built:**
  - **One Activity section** (`request-activity.tsx`) replaces the Journey (its outline, "Requester:" line, Follow-up
    of link and "Release and handover history" fold) and the Activity timeline (Arc `Timeline`'s day groups). It is
    the column's last part, after Files, the design link and Iterations; the Conversation section is gone.
  - **The stream** (`request-activity-model.ts`), oldest first, among the comments by time: "‹filer› requested this"
    (a Follow-up Request's reason under it, as prose), "‹assignee› picked it up" and "marked it Done" (the current
    assignee, decision 5; Done only while its time is saved), "recorded / corrected the release" (reason; Released,
    Audience, Due; Evidence with links in a new tab, B21; value before release; a fixed window; on the last one while
    Measuring, "The due date does not close this Request automatically."), "handed it over to ‹name›", "voided an
    incorrect release", "closed it with the result" (evidence, observed window) or "without a result", "corrected the
    ‹field›" per closure correction (value, correction, reason; decision 6), and after pickup "‹reviewer› said it looks
    good" / "raised a concern" (its text). No unreached step, no day groups. Arc `CommentThread` gains Lane's `events`
    rows and a `labels.list` name (hash and log in `log-touch-targets.md`).
  - **Drawn in the first render:** the Request's read gains `pickedUpAt`, `doneAt`, `closureCorrections`,
    `followUpReason` and `reviewAnswers` (columns and two subselects on the existing detail read; no route, table or
    migration). Names only the journey's read brings (who released, closed, corrected) are held one name wide. The
    journey outline becomes `stepOutline`, the step's buttons held at their size (#295).
  - **Reviewers** sit after the PRD while the live Request is Open (`OpenReviewers`), their heading a section's.
  - **Your step** after the stream (`currentStep()`, `JourneyStepActions`): only what the reader can take now, every
    one plain, never greyed, no instruction for someone else; today's split kept (decision 8: Reopen and Create
    follow-up Request visible, More with Void last; B32, B36, #563). Anyone who may mark it Done gets a plain Mark
    Done there (the lifecycle button with its #280 guard; decision 4). The bar's jumps, the forms' focus after a save,
    the comment count and the comment box's Escape go to `#activity-heading`; `#journey-heading` is gone (B1, C2-4
    hold).
  - **The comment box** (`CommentDock`): pinned to the column's foot from 641px (the wrapper adds no box), sticky
    inside Activity at 640px and below (the column draws no scroll box there, so the page's scroll holds it), riding
    above a phone's keyboard through `useKeyboardInset`. Viewers keep it.
  - **Skeletons:** the page's and the preview's hold the Activity heading, two rows, a comment and the pinned box
    (B27, `ActivitySkeleton`).
  - **Docs:** the stream, the step and the box have their own page, `docs/design-system/request-pane-activity.md`
    (the composition page is near the token budget); `request-pane-composition.md`, `current-scope.md` §10 and the
    `log-touch-targets.md` Arc log follow.
- **Tests:** `request-activity-first-render.test.ts` (UI config, red on the base): Open, In progress, Measuring and
  Closed rows oldest first with comments by time, a release with its reason, audience and evidence, a handover, a
  reviewer's answer after pickup, closure corrections, the follow-up's reason, no unreached step, no Journey, Reviewers
  only while Open, Mark Done in the step, no greyed button or other-person instruction, the box for a Viewer.
  `request-timeline-model-steps.test.ts` and `-reopen-and-live.test.ts` cover the step (the year-turned moment test
  went with the Journey's lines); `loaders-detail.test.ts` the new columns. `journey-step-details.test.ts` went with
  its component (its corrected-result case is in the new test). `e2e/request-activity-column.spec.ts` (new, in the CI
  set) measures the pinned box at 1440, the sticky one at 390 and the keyboard. The journey-current, closing, no
  measurable impact, popups, pane finish, bar close jump, section headings, frame loading (B27), comment posting,
  one-voice (B5), outcome, release, reviewers, inbox layout, touch targets and role specs follow the new column.
- **Gates run:** GATES
- **Walked:** WALK
- **Calls made while building (for Nikhil):**
  - The history rows are verbs, to read as "‹name› requested this" does: "recorded the release", "corrected the
    release", "voided an incorrect release", "handed it over to ‹name›" ("from ‹name›" when someone else did it). The
    spec said "today's historyLine words" ("Release recorded", "Handed over").
  - Whoever may mark it Done, the assignee included, gets the plain copy after the stream, as Record release and Close
    get theirs beside the bar's filled button.
  - A closure without a result has no facts under its row: its reason is the Goal's (#719).
  - A reviewer's row names the reviewer by their current name, else the name they were asked by.
  - The stream stays inside Arc's bordered thread, with its "‹n› comments" header; its list is named "What happened
    and what was said".
- **Not done:** a physical phone (the keyboard is a stand-in visual viewport), WebKit, VoiceOver itself, the Lane
  Staging check after merge.
- **Next:** review, merge into `feat/715-requests-polish`, then the spec's PR to `main`.
