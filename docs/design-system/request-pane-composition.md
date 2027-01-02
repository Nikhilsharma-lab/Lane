# Request pane composition

Use this for the Request page and the in-flow Request preview beside Requests or Inbox. They are one component at
two widths (spec #631, #635): today's `RequestDetailPane` / `RequestDetailView` in the Inbox layout, after Arc Pro
Inbox triage's open item. Never build a second visual mock. For colour provenance, read [Lane tokens](lane-tokens.md);
runtime values and editing rules are in [the theme file](theme-file.md).

**Approved, being built (spec #715, approved 2026-12-23):** the side panel's This Request, follow-up tree and 420px
dock rule (#720) and the Activity stream (#721) replace what this page describes; the list's rows (#716), its
toolbar, status menu, group headers and empty lines (#717), the bar's slot and More actions (#718) and the column's
brief (#719) are built and described below.
This page still describes what is built; each ticket rewrites its part as it ships. Build from the spec, not from
the sections below, where they differ.

## Sources and responsibilities

| Reference                                                                     | Reused structure                                                     | Lane responsibility                                                   |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Arc Pro `inbox-triage` with `screen-shell` (licensed derivation, not mounted) | Open-item toolbar and stepper, subject and meta line, customer panel | Saved Request data, today's actions and permissions, no sample data   |
| [Arc timeline](https://uiarc.dev/components/timeline)                         | Grouped history, aligned markers and vertical connectors             | Only saved lifecycle events; no invented activity                     |
| [Arc comment-thread](https://uiarc.dev/components/comment-thread)             | Enclosing thread, unboxed comments, author/time row, inline composer | Existing permissions, optimistic posting, drafts and failure recovery |

The Inbox triage derivation and its original hashes are in
[the beta bar log](arc-sources/log-beta-bar.md#spec-631-the-request-page-in-the-inbox-layout-635-2026-12-15), and the list's
row and page rules (#636) [after it](arc-sources/log-beta-bar.md#spec-631-the-requests-list-in-the-triage-layout-636-2026-12-15). Lane
doesn't mount `ScreenShell`, and takes none of its sample data, Stripe or GitHub panels, snooze, resolve, channels or
shortcut dialog.

## The three parts

```text
Bar (sticky)    Back · stepper "29 of 32" · trail ending in LAN-n (and the title once it scrolls away)
                Subscribe · More actions · slot · panel toggle ]   (phones: Subscribe and the stepper in More actions)
Reading column  title · meta line (the stage or Status and Priority, "n comments", Follow-up of)
                Problem · Goal · No measurable impact · PRD · the rest of the record
                Journey · Activity · Iterations · Files · design link · Conversation and its form (until #721)
Side panel      Requester's card · properties · Follow-up of / Follow-ups · Other Requests
```

- **Bar** (#718). `DetailStrip` on the page (`PageStrip` with `leading`, `aside`, `tools`, `action`, `overflow`); the
  preview's `PeekStrip` leads with the list's stepper (`PreviewStepper`, #636) or, in the Inbox, Close. `tools` holds
  Subscribe and one More actions menu (`detail-more-actions.tsx`), `action` the slot, `overflow` the panel toggle.
- **More actions** (an Arc `DropdownMenu`): Copy link, Copy code, Open full page (the preview's, a real link inside
  the item), then Edit Request, then Delete Request, last and apart in the destructive style. Edit and Delete appear
  for an Open Request's creator or an Admin; their dialogs' triggers are never shown (`HiddenEdit`), the items press
  them, and focus goes back to More actions. On a phone it also holds Subscribe and Previous and Next Request; in a
  preview 560px wide or less, Subscribe (#696).
- **The slot** (`nextStep()` in `detail-next-step.tsx`, one `Slot`): the reader's own step as one filled button (Pick
  up for anyone who may pick it up, Mark Done and Record release for the assignee, Close Request or Close without a
  result for the Requester); for a pickup that waits on a PRD, "Add PRD or brief" (secondary, warning ink,
  `CircleAlert`) to the Requester or an Admin, which scrolls only the column to the PRD section's own control and
  focuses it, and "Needs a PRD or brief from ‹first name›" in the same ink to everyone else; for one that waits on the
  goal (spec #715, decision 3), "Finish the goal", which opens Edit Request on its measurement plan, and "Needs a goal
  from ‹first name›" (the PRD comes first when both are missing); "Close opens on ‹date›" in the quiet ink with a
  calendar icon until the Requester can close; someone else's step as their avatar and "‹first name› to ‹step›", or
  "Waiting for someone to ‹step›" when nobody is named or they have left (a Viewer on an Open Request reads "Waiting
  for someone to pick it up"); nothing once Closed. It never greys a button and says nothing about the reader's role.
  Record release and Close open the Journey's own form. Anyone who may mark it Done today keeps that in Status and
  the Journey (decision 4).
- **Stepper.** The list's own sequence when the Request was opened from it; otherwise the list's default order
  (`loadDefaultRequestOrder`, streamed in a Suspense slot by `DetailDefaultOrder`), so a deep link and a reload step
  too. `pageSequence` decides.
- **Side panel** (`detail-side-panel.tsx`), read by `loadRequestSidePanel` under `seeable`: the page reads it in its
  render, the preview in `GET /api/requests/[id]`'s payload. The card has no email.

## The reading column's brief (#719)

- **Meta line** (`DetailMetaLine`): `--text-secondary` at `--text-sm`, parts set apart by a hidden dot: the stage
  (Measuring: "Measuring until 1 Nov · due in 3 days", "due today", "overdue 2 days" in `--request-warning-ink`),
  "‹n› comments" (only with comments; #700's touch target), "Follow-up of LAN-n ‹title›" at every width. Below the
  dock or folded the stage is Status with Priority beside it; docked, text. No "Can’t pick up yet" Alert.
- **Goal** (`ExpectedImpactSummary`, Intake's review too): "Goal" once; "‹metric› · ‹goal›" at the body's size (or
  a check's words); a quiet line per guardrail ("‹metric› stays at or below 50"); one small line for Audience ·
  Platform · window. Once Closed the Result sits beside the goal (or "Closed without a result: ‹reason›"),
  guardrails say held or breached, and What we learned follows. Corrections stay in the Journey until #721.
- **PRD:** a link by its domain; the address is its name and its `Tooltip`. The offer reads "Use LAN-3’s PRD".
- **Reviewers** lose the explainer and "No reviewers yet."; an empty **Iterations** is one line.
- **Measure:** Problem, Original Request, Suggested change, the record's answers, the Goal's written parts, the No
  measurable impact reason, comment bodies and Activity reasons stop at `--lane-prose-width`; the title, lines,
  numbers and the comment box keep 720px (`e2e/request-prose-measure.spec.ts`).

Headings: the title is the page's h1 and the preview's h2; sections and the panel's blocks are one level below
(`SectionHeading`, `PreviewHeadings`). Every section heading in the reading column takes `.sectionHeading`
(`detail.module.css`), so they are one size, weight and line height on the page and in the preview (#697).

## Folding and widths

- From a window of 1080px the panel docks beside the column (320px, its own scroll, one rule at its edge), on the page
  and beside the Requests list's preview (`dockPanel`), where the list's area keeps more than 680px beside it: on a
  window that can't fit the list, the preview and the docked panel, the panel opens in the popup and the preview stays
  (Nikhil, 2026-12-16). ] and the toggle fold it. The fold is kept in `localStorage`
  under `lane:request-side-panel` (`side-panel-fold.ts`, read through `useSyncExternalStore`, "open" on the server),
  shared by the page and the list. Nothing else goes in `localStorage` without a decision (the list's preview fold,
  below, is the spec's own).
- Below 1080px, and always in the Inbox's preview, the toggle opens the same panel in
  `@/components/popup/adaptive-dialog` (centred from 640px, a bottom sheet below), loaded lazily on the toggle's first
  press or focus. The Properties drawer is retired.

## The Requests list (#636, the Triage layout)

```text
List (312–360px)                   Preview (the rest)                     Side panel (320px, from a 1080px window)
◷ All 60 ⌄ · · · ⧩ ≡ ⚟ | ◫ ▯        stepper "3 of 36" · LAN-n · tools …    Requester's card · properties · …
⌄ Open 3 · · · · · · · · · · · · +
title, up to two lines · · · age
status · priority · LAN-n · [Requester] · Project · ●● · signals … assignee
```

- **The status filter** (spec #715, #717) is one Arc `DropdownMenu` button at every width (`tasks/status-menu.tsx`):
  the current view's glyph, its full name (never cut: "Due soon or overdue" reads whole at 390), its count as a bare
  muted number, and a chevron. The menu opens under it and lists every view with its glyph and count, the current one
  checked; the items are `menuitemradio`s (A29), each read with its count in words ("Open (3 Requests)"). Counts are
  within the shown Project (`status-view-counts.ts`): Open and In progress count the loaded rows; Done, Measuring,
  Closed and Due soon or overdue take the list read's counts, which come per Project from the same query
  (`finishedCountsOf`, decision 2 on spec #715), so they are exact past the newest 50 and match the group headers. A
  title or label filter doesn't narrow them.
- **The toolbar's buttons** are Arc ghost icon buttons at `--toolbar-icon-size`, none with a border, each with its own
  glyph and a tooltip: the title filter (`Funnel`, A214), Add filter (`ListFilter`, Arc `FilterMenu` with
  `triggerVariant="ghost"`), Display (`SlidersHorizontal`), a rule, then the preview toggle (`Columns2`, its tooltip
  with Space) and the summary (`PanelRight`). Touch keeps the 32px look and the 44px tap (A27).
- **Group headers** are the chevron, the name and a bare count in `--text-muted` right beside it, with no bar or fill
  (hover draws `--interaction-hover`). The row's name reads the count in words ("Open, 3 Requests"). Every header keeps
  the + cell, empty but on Open's, so the cells line up down the list (decision 1 on spec #715; this replaced #702's
  counts at one edge).
- **The list's empty lines** (`ListEmptyState`) draw their icon in `--text-muted`, a status view's glyph included, so
  "Nothing is Closed yet" never draws the success green; their words are unchanged (A224). The first-run welcome sits
  on the same quiet toolbar row, unchanged.

- **Triage rows put the title first** (spec #715, #716). Line 1 is the title, cut by line clamp at two lines with no
  tooltip (the whole title stays in the DOM and the row's name, and the preview shows it whole), and the age at the
  right edge. Line 2 holds the status glyph, the priority glyph and the code, then a middle that shortens (the
  Requester when its Display switch is on, the Project, label dots, Follow-up of, the follow-ups fold, blocked,
  concerns and due), then the assignee's avatar, the row's one avatar. The Requester, the Project and the labels
  shorten first, in that order (`flex-shrink` weights); the signals never do. Once those three have nothing left, a
  signal is drawn whole or not on the line (#696's rule): one that doesn't fit wraps to a hidden second line, so the
  later ones (due last) go first. The follow-ups fold, a control, is drawn first so it never goes (#696). Their words
  stay in the row's name and the preview.
- **No chips on a row.** The Project and the Requester are plain text in `--text-secondary` that keep their popover
  ("View Project Requests"). Labels are dots, named in Arc's `Tooltip` and the row's name. Blocked, concerns and due
  are an icon in `--state-warning-icon` and words in `--request-warning-ink`. Follow-up of and the follow-ups fold
  are quiet text buttons (Arc's ghost inks). Nobody assigned is a dashed circle at the avatar's size.
- **One-line rows** (the preview folded) take the same choices in their own order: the code, status, the title,
  priority, then the right-hand cluster (the Requester, the Project, label dots, the signals, the assignee and the
  date). By the list's width they drop the label dots (600px), the Requester and the Project (520px), the assignee
  (380px) and the date (300px); the signals drop last, never by width.
- **Display.** One "Requester" switch, off by default, shows `requesterName ?? creatorName` on both layouts; "Submitted
  by" is gone. On Triage rows Status, Project, Labels, Requester, Submitted (the age) and Assignee each show or hide
  their part. Column visibility stays in memory (`ListViewState.columnVisibility`).
- **Fills.** The previewed row draws `--accent-subtle` and keeps it when hovered, pressed, checked (its checkbox shows
  the check) or while its menu is open. A checked row draws `--selection-background`, and its checkbox always shows;
  while any Triage row is checked, every row shows its checkbox. Hover and an open menu draw `--interaction-hover`.
- **Priority** draws in one ink: Low, Medium and High in `--text-secondary` wherever the glyph draws; Urgent keeps
  `--state-danger-icon`, None `--text-muted` at `--lane-opacity-medium`.
- **Which panes show** is `list-panes.ts`: the preview shows beside the list while the list's area (its page width,
  measured) is wider than 680px, and the panel docks only where that area less the panel's 320px still is, so the
  panel never takes the preview's width; at 680px and below the list stands alone with Triage rows and a
  click or Enter opens the page; at 440px rows drop the Project and the secondary words of Follow-up of and the fold
  ("↰ LAN-3", "2 ▾"), and the signals keep theirs. The 1280px fine-pointer gate is gone from the list; the Inbox keeps
  it (`usePeekAvailable`).
- **Focus drives the preview** (`usePreviewTarget`): the focused row's Request; on arrival the first Request, or the
  one `lane:request-return-focus` restores. A click focuses and previews; Enter opens the page; J, K, ↓ and ↑ move and
  the preview follows. A view change that leaves its Request out moves it to the new first Request. The previewed
  Request's neighbours are read ahead (`request-peek-memory`), so J and K stay instant.
- **Folds.** Space or the toolbar's preview button (`Columns2`, "Hide/Show preview") folds the preview, the panel with
  it, and the list takes the full width with today's one-line rows; kept under `lane:request-preview`. ] folds the
  panel alone. Esc closes a form in the preview, else clears checked rows; it never closes the preview.
- **The stepper** counts each Request the list draws once, nested copies too, over the rows shown so far
  (`previewStep`); Show more raises the total. Its buttons keep focus as the next Request replaces the bar.
- The summary takes the preview's place while open; an empty list shows its empty state at full width.
- Before the browser measures, the server's open layout keeps the preview's place where the page is wide enough
  (`.previewPending`), so its arrival moves nothing; it mounts standing still, and Space slides it out and back.

```css
/* Correct: the Triage row outranks request-rows.module.css with its own module's `.row[data-triage-row]`. */
.row[data-triage-row] [data-request-title] {
  -webkit-line-clamp: 2;
  line-clamp: 2;
}
```

- While the panel isn't docked (narrower, or folded), the meta line shows Status and Priority, editable as in the
  panel. Docked, it says the stage as text (#719).
- The bar shows the title once the heading leaves the column's scroller (an intersection observer). At 640px and
  below it hides, and Subscribe and the stepper fold into More actions (#696: a phone's bar has no room for them
  beside the code, the slot and the panel toggle).
- The slot's lines are never cut (#696). In the bar a long one takes a second line. Below a 1080px window, and in a
  preview 560px wide or less, "Needs a PRD or brief", "Needs a goal", "Close opens on" and someone else's step leave
  the bar and read in full under the title and its meta line (`DetailWaitingLine`). The filled
  button, "Add PRD or brief" and "Finish the goal" stay in the bar.
- Names give way last (#696). The bar's trail gives up the workspace's name first, then the Project's, and the
  Request's code stays whole; on a phone the code ends in "…" only when the buttons leave it no room. Tools fold
  before a name is cut: in a preview 560px wide or less Subscribe goes into More actions, and on a phone "Add PRD or
  brief" shows "Add PRD" (its name stays whole, #718). In a preview 440px wide or less the stepper's count ("3 of
  36") goes too; its name still says it. A crumb left with no room for two letters is hidden whole, from sight and
  from Tab, never drawn as a sliver (`useSqueezedCrumbs`).

```css
/* Correct: the panel docks by the window's width, and the line gives way only while it does. */
@media (min-width: 1080px) {
  .frame:has(> .panel) .compactProperties {
    display: none;
  }
}
```

## Spacing and surfaces

- The column is about 720px and centred in its scroller; title, meta line and body share its inset.
- Separate content groups with `--space-4` and the quiet rule between sections; the panel's blocks use the same rule.
- Keep Arc CommentThread's outer border and composer separator; do not wrap every comment in another card.
- Timeline markers align to the first text line. Use the component's row padding and connector geometry together.
- Use existing type, icon and stroke tokens. Supporting metadata is smaller than body text.

## Forms and state

Use `DetailConversation` with the installed `CommentThread`. `readOnly` suppresses upstream reply, reaction, edit
and resolve controls; Lane's composer keeps the posting permission. Pass no composer for a Viewer. The textarea has
its Comment label, linked error, plain text and Command/Control+Enter. Post stays disabled while empty or sending.
Failure restores text. The per-Request draft store keeps drafts across Requests.

## Motion

The preview's fold and unfold (Space) slide on transform only (0.2s in, 0.15s out) and stand still under reduced motion;
its first showing on arrival stands still.
Replacing the Request (J and K, another row), folding the panel and the title appearing in the bar are immediate.

## Check before accepting

Walk the page as Admin, Member and Viewer at 1440, 1024, 768 and 390, light and dark: the bar fits, the panel
docks or opens in the popup, ] folds it and the fold survives a reload. Verify Escape and focus return, the
comment count's jump, draft retention and error recovery. `request-page-bar.test.ts` covers what each reader is offered;
`e2e/request-page-inbox-layout.spec.ts` walks it. On the list, `e2e/request-preview-beside-list.spec.ts` walks the panes,
folds and keys across the 1080px and 680px rules, and `list-panes.test.ts` holds the rule;
`status-menu-first-render.test.ts` covers the status menu and the headers' counts. Never run database-reset
tests for a visual review.
