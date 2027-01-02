# December 30: the bar offers only what you can do and says whose step it is (#718), built; its branch is pushed

Issue [#718](https://github.com/Nikhilsharma-lab/Lane/issues/718), the third build ticket of spec
[#715](https://github.com/Nikhilsharma-lab/Lane/issues/715). Branch `feat/718-action-bar-slot` (on
`feat/715-requests-polish` at `bea8e010`, with #716's `2d9b49b8` merged in), in an agent worktree; it merges into the integration branch, not `main`.
Notes, run scripts, suite logs and walk screenshots: `~/Documents/Work/lane-build-notes/718/`.

- **Built:**
  - **The slot** (`nextStep()` in `detail-next-step.tsx`, the spec's `Slot`): the reader's one filled button; "Add
    PRD or brief" (secondary, warning ink, `CircleAlert`) for the Requester or an Admin while pickup waits on a PRD,
    which scrolls only the column to the PRD section's control and focuses it; "Needs a PRD or brief from ‹first
    name›" for everyone else; "Finish the goal" and "Needs a goal from ‹first name›" when it waits on the goal, the
    PRD first (decision 3; Finish the goal opens Edit Request on its measurement plan); "Close opens on ‹date›" with
    a calendar icon; someone else's avatar and "‹first name› to ‹step›" ("to close it" replaces "to record the
    result"); nothing once Closed. Mark Done stays the assignee's in the bar, and in Status and the Journey for
    whoever had it (decision 4).
  - **Never greyed:** `LifecycleButtons` no longer draws a disabled Pick up; the Viewer's sentence (`VIEWER_LINE`)
    and the "Closed" link are gone (#660, #661: Viewers keep the comment box). The Alert stays until #719.
  - **More actions** (`detail-more-actions.tsx`), one menu on the page and in both previews: Copy link, Copy code,
    Open full page (a real link: Arc `DropdownMenu` items take `link`, logged in `log-touch-targets.md`), Edit
    Request, then Delete Request, apart and destructive. Edit and Delete keep today's rule and their dialogs, whose
    triggers are never shown. On a phone it also holds Subscribe and Previous and Next Request; in a preview 560px
    or narrower, Subscribe (#696).
  - **Phones:** the slot's lines read under the title below a 1080 window and in a preview of 560px or less, as
    `DetailWaitingLine` did; on a phone "Add PRD or brief" shows "Add PRD" and "Close without a result" shows
    "Close" (it was 11px too wide to leave the code whole at 390); both keep their whole names.
  - `firstName` moved to `src/lib/name-rules.ts` (#346's rule, now shared with Settings).
  - More actions opens Edit Request and Delete once the menu has closed and handed focus back to it: opened from the
    item, the dialog lost focus to that hand-back as the menu left (`edit-goal-as-metrics-arrive` caught it).
- **Checked locally** (after merging #716): typecheck, lint, `biome ci`, `design:check`, `build` and `bundle:check`
  pass; the unit suite passes (472 files, 5,320 tests; on the last run one file's worker timed out starting on a
  busy Mac and passed alone; the slot's 50 role-by-stage cases are in `request-page-bar.test.ts`, red on the base); the CI e2e set passes 24 of 24 on the production build. The e2e specs
  this diff changed pass on the production build, the ones that open Edit Request or Delete three times each, except
  two steps that send an invitation email, which needs Resend's real key (`workspace-roles-admin-and-member`'s invite
  and `workspace-roles-server-refusals`' Admin writes). Walked as Ada (Admin), Mina (Member) and Vera (Viewer), light
  and dark, at 390, 768, 1024 and 1440, with reduced motion, More actions by keyboard (104 screenshots in `walk/`).
- **Not done:** a physical phone, WebKit, a Closed Request in the browser (the first render covers it), the Lane
  Staging check after merge.
- **Next:** review, merge into `feat/715-requests-polish`, then #719 (the meta line takes the lines' place under the
  title, and the Alert goes).
