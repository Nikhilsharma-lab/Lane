# December 30: the Requests list's rows put the title first, on both row layouts (#716), built; its branch waits for the integration merge

Issue [#716](https://github.com/Nikhilsharma-lab/Lane/issues/716), the first list ticket of spec
[#715](https://github.com/Nikhilsharma-lab/Lane/issues/715). Branch `spec/715-716-rows-title-first`, cut from the
integration branch `spec/715-list-and-request-polish`, in an agent worktree. #718 (the action bar) was built beside it
on the same integration branch. Notes, run scripts, walk logs and screenshots: `~/Documents/Work/lane-build-notes/715/716/`.

- **Built:**
  - **Triage rows, title first.** The title on up to two lines, cut by line clamp with no tooltip (whole in the DOM
    and the row's name), the age at its end. Then one quiet line: the status and priority glyphs, the code, a middle
    (the Requester when switched on, the Project, label dots, Follow-up of, the fold, blocked, concerns, due) and the
    assignee's avatar. The Requester's avatar and name left the row. The Requester, the Project and the labels give way
    first; the signals keep their words and are drawn whole or not at all (#696's rule).
  - **No chips on either layout.** The Project and the Requester are plain text that keep their popovers; labels are
    dots named in a tooltip; blocked, concerns and due are an icon and words in the warning ink; Follow-up of and the
    fold are quiet text buttons (#553 and #562 updated wherever they said "pill"). Nobody assigned is a dashed circle.
  - **One-line rows** take the same choices in their own order; the label dots, then the Requester and the Project,
    then the assignee and the date drop by width, and the signals never do.
  - **Display:** "Submitted by" (`submittedBy`) is gone; one "Requester" switch, off by default, acts on both layouts.
    Every switch acts on Triage rows. The Properties chip group moved to `tasks/display-properties.tsx`.
  - **Priority** draws Low, Medium and High in `--text-secondary` wherever the glyph draws; Urgent stays red.
  - **Fills:** the previewed row draws `--accent-subtle` and keeps it hovered, pressed, checked or with its menu open.
  - The list's loading placeholder takes the new row shape (a checkbox column, the title line, the meta line).
- **Tests:** `request-row-first-render.test.ts` (UI config) renders `RequestRow` on both layouts and the Display
  properties: title first, the accessible name, signals as words, label names as text, the dashed circle, one avatar,
  the Requester switch and every Triage switch. Ten of its seventeen tests were red on the base. The rows, follow-ups
  and preview-beside-list specs follow the new markup; `row-identity-system` snapshots re-recorded.
- **Docs:** `request-pane-composition.md`'s list section, the arc-sources log (`log-touch-targets.md`),
  `current-scope.md` §10 and `lifecycle.md` (#553 wording).
- **Calls made while building (for Nikhil):**
  - Signals that don't fit once the Requester, the Project and the labels have nothing left are drawn whole or not on
    the line (#696's rule kept), never cut to a stub; the follow-ups fold is drawn first among them (#696: a control
    is never the one left off). So beside the preview, a Measuring Original Request with follow-ups can lose "Due in
    2 days" from its line (it stays in the row's name and the preview).
  - Follow-up of and the fold are the row's own native buttons with Arc's ghost inks, not Arc's `Button` (24px tall,
    more than the row's 20px line), as the row's glyphs and properties already are.
  - At a list 600px wide or less, one-line rows show Follow-up of and the fold by code and count only.
- **Checked locally:** typecheck, lint, biome, `design:check`, the production build and `bundle:check` pass; the full
  `pnpm test` passes (472 files). The rows, follow-ups, preview-beside-list, list-remembers-place, prd-pickup,
  create-follow-up and row-identity specs pass on the production build. Walked on Copperline as Priya (Admin), Hannah
  (Member) and Omar (Viewer), light and dark, 390 / 768 / 1024 / 1440, reduced motion on, by keyboard (J, K, Space,
  ]), with the 170-character title added: no bordered chip, one avatar a row, title first, no signal cut while
  something could give way, no sideways scroll. The previewed row's light tint was checked by eye at 1440.
- **Not done:** VoiceOver itself, a physical phone, WebKit, and the Lane Staging check after merge.
- **Seen, not fixed:** a Requester or Project that has nearly given way can show a sliver of its first letter
  beside the preview. `row-identity-system`'s comment-row snapshots were 1px off on the base too (63 against 64px)
  and were re-recorded with the row snapshots.
