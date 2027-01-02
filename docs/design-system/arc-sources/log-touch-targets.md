# Change log: touch sizes and tap targets

Part of [the Arc source ledger](../arc-sources.md), which lists every part.

### Spec #631's review: touch keeps the theme's sizes and a 44px tap target (2026-12-16)

Nikhil (2026-12-15, "do whatever is best for touch"): on a coarse pointer controls look 28 / 32 / 36px, rows 36px and
icon buttons 32px, as #618's touch sizes in the theme's one device rule, and every tap target keeps a 44px hit area
through an invisible extension; adjacent rows share the gap between them. The theme adds `--lane-touch-target` (`0px`
with a mouse, `44px` in the device rule; bridged as `--touch-target`) and the touch menu row (`--lane-menu-row-height`
36px). Upstream Arc instead grows each of these to a visible 44px with its own coarse-pointer rule; those rules are
removed, and the components read the theme's values.

- `src/components/arc/blocks/workspace-sidebar/workspace-sidebar.module.css`: rows (`.row`, `.projectFolder`, the New
  Project trigger) keep the theme's `--sidebar-row-height` (36px on touch) and a `::after` reaching 44px; `.panel`,
  `.section` and `.list` open a row gap of `--touch-target` less the row, so neighbours share it. `.headerAction` keeps its 32 × 36px and `.createButton` the
  toolbar icon size (28px, 32px on touch), each with a `::before` reaching 44px. The phone rule keeps only the account
  button's 44px. With a mouse nothing changes.
- `src/components/arc/filter-toolbar/filter-toolbar.module.css`: the icon-only filter trigger and the popover trigger
  keep the toolbar icon size (32px on touch) with a `::after` reaching 44px, in place of the visible 44px.
- `src/components/arc/context-menu/context-menu.module.css`: menu rows keep `--menu-row-height` (36px on touch) with
  a `::after` reaching 44px, and sit `--touch-target` less the row apart, in place of the visible 44px.

### The filter panel's comment names no retired option (#667, 2026-12-18)

- `src/components/arc/filter-toolbar/filter-toolbar.module.css`: A227's comment on `.filterPopover` no longer names
  "Waiting to be taken on", an option that went with Guest submissions (#664); the panel still fits its longest option
  with its count. Only the comment changed.

### Activity's times keep two digits (#697, 2026-12-23)

Nikhil (2026-12-23): fix the morning time. Lane writes a time as "07:26" (`src/lib/dates.ts`); upstream's
`hour: "numeric"` wrote "7:26" in the locale Lane passes (`DATE_LOCALE`).

- `src/components/arc/timeline/timeline.tsx`: a row's time and its full hover text format the hour as `"2-digit"`.

### The beta bar hydrates the same with reduced motion on (#697, 2026-12-23)

- `src/components/arc/announcement-bar/announcement-bar.tsx`: reduced motion takes effect after hydration
  (`useReducedMotionSafe`, as in the sidebar and the Timeline). Before, someone with reduced motion on got the fade's
  styles in the browser over the server's slide styles, and React reported the mismatch.

### Single-choice menu items read as radios (#700, 2026-12-23)

- `src/components/arc/context-menu/context-menu.tsx`: an item with `checked` renders as `menuitemradio` with
  `aria-checked`, as Arc's `dropdown-menu.tsx` already does (its Build 5 entry in
  [Intake and the Request composer](log-intake-and-composer.md)), in place of `menuitemcheckbox`. This replaces the
  "Checked leaves use `menuitemcheckbox`" line of [Linear preview and toolbar follow-ups](log-linear-preview-and-toolbar.md).
  Every Lane menu that passes `checked` is a single choice: Status and Priority, in the row menu and the row's glyph
  menus (`request-row-actions.tsx`). No Lane menu is multi-choice (`project-context-menu.tsx` passes no `checked`), so
  no item keeps the checkbox role. The visible check is unchanged.

### Request rows put the title first, with no chips (spec #715, #716, 2026-12-30)

- No Arc file changes. `request-row.tsx`, `request-properties.tsx`, `request-rows.module.css` and
  `request-triage-row.module.css` stop drawing Arc's `Badge` on a row: the Project, the Requester and the status are
  plain text in `--text-secondary` inside the property's popover trigger (Arc's `Popover` as before); labels are
  `LabelDot`s with Arc's `Tooltip` naming them; blocked, concerns and due are a Lucide icon in `--state-warning-icon`
  and words in `--request-warning-ink`.
- Follow-up of and the follow-ups fold are the row's own native buttons (`.quietButton`) with Arc's ghost button's
  inks and fills (`--text-secondary`, `--foreground` and `--interaction-pressed` on hover and press), not Arc's
  `Button`: its smallest size is 24px tall with 10px padding, taller than the row's 20px line, and the row's other
  controls (the glyphs, the properties) are native buttons for the same reason.
- Nobody assigned is a dashed circle at the avatar's size in `--text-muted` (`request-picker-avatar.module.css`), the
  way Arc's `comment-thread` marks a deleted comment, in place of the bordered person icon.
- `row-presentation.module.css`: the priority glyph's Low, Medium and High draw `--text-secondary` wherever it draws
  (rows, the side panel, the priority picker, the row and filter menus); Urgent keeps `--state-danger-icon`.

### More actions holds a link: Open full page (#718, 2026-12-30)

Spec #715 (approved 2026-12-23) moves the preview's Open full page into the bar's one More actions menu. The
orchestrator's call on the spec's decisions: it stays a real link inside the item, so a modified click opens a new tab.

- `src/components/arc/dropdown-menu/dropdown-menu.tsx`: an item may carry `link`, an empty link element; the item then
  renders as it (Radix `Item` `asChild`) with its icon and label inside. Enter presses the link as a click would.
- In use, not in Arc source: the bar's More actions (`detail-more-actions.tsx`) is `DropdownMenu` with a ghost icon
  trigger, Delete Request last with `separatorBefore` and `destructive`; Edit Request and Delete keep their dialogs,
  whose triggers are never shown and which the items press. The slot's "Add PRD or brief" and "Finish the goal" are
  Arc's secondary `Button` in the warning ink; someone else's step shows Arc's `Avatar` at 20px, hidden from screen
  readers beside the first name (`detail-next-step.tsx`).

### The Requests toolbar, status menu and group headers read quietly (spec #715, #717, 2026-12-30)

Decided with Nikhil on #686 (D6, D7, D10, D11) and on spec #715 (decisions 1 and 2, 2026-12-25).

- `src/components/arc/dropdown-menu/dropdown-menu.tsx` and `dropdown-menu.module.css`: an item gains an optional
  `meta`, drawn at the row's end before its trailing icon and read with the label (`trailingIcon` stays
  `aria-hidden`). The status menu puts each view's count there: a bare number for the eye, "12 Requests" for a screen
  reader. Items without `meta` are unchanged. The menu also takes `align` (`"end"`, Arc's, by default, or `"start"`),
  so the status menu, at the toolbar's start, opens under its button rather than over the sidebar.
- `src/components/arc/filter-toolbar/filter-toolbar.tsx`: `FilterMenu`'s popover trigger takes `triggerVariant`
  (`"secondary"`, the default, or `"ghost"`), so Add filter sits borderless beside the toolbar's other ghost icon
  buttons. The touch extension and sizes are unchanged.
- Adaptations in use, with no Arc change: the status filter (`tasks/status-menu.tsx`) is one Arc `DropdownMenu` with
  a custom trigger, an Arc ghost `Button` (`morph="plain"`) holding the view's glyph, its full name, its count and a
  chevron, at every width; every item passes `checked`, so the views read as radios (A29), and Arc's check is kept on
  every row, shown on the current one, so the counts line up. Arc `ChipGroup` and the "N more" fold leave the status
  filter (Display still uses `ChipGroup`). The title filter, Display, the preview toggle and the summary are Arc ghost
  `Button`s, with a rule before the preview toggle. The list's empty lines wrap Arc's `EmptyState` in
  `list-empty-state.module.css`, which draws its icon in `--text-muted`, never a status's ink.

### The reading column's brief: meta line, one Goal, the PRD by its domain, the measure (#719, 2027-01-02)

- No Arc file changes. The meta line (`detail-properties.tsx`) is text in `--text-secondary` with today's Status
  (`RequestStatusControl`, Arc `DropdownMenu`) and Priority (Arc `Select`) controls below the dock; the Measuring due
  tag (Arc `Badge`) leaves it for words, and stays in the panel's Status row until #720. The "Can’t pick up yet" Arc
  `Alert` is gone from the Request view.
- The PRD link is the trigger of Arc's `Tooltip` (`morph="plain"`), which holds the whole address.
- Comment bodies stop at `--lane-prose-width` through `CommentThread`'s documented `className` (`.thread p` in
  `detail.module.css`), so Arc's `comment-thread.module.css` is untouched.

### The side panel: This Request, its follow-up tree and the Requester (#720, 2027-01-02)

- No Arc file changes. The panel's Priority is Arc's `Select` with a custom trigger, an Arc ghost `Button`
  (`morph="plain"`, `RequestPriorityPicker quiet`) that holds the glyph and the value's text and fills on hover,
  keyboard focus and while its listbox is open (`detail-side-panel.module.css`); it is never a chip. The meta line and
  Intake keep the secondary trigger.
- The Labels value is each label's dot and name; the panel no longer draws Arc `Badge`s for labels (the 11px Labels
  chip #677 kept is moot), and the Measuring due tag (Arc `Badge`) is gone with the Status row.
- The follow-up tree and Their other Requests are Lane rows after Arc Pro Inbox triage's Other conversations (title,
  then code · status · day); the card is Arc's `Avatar` (`lg`) with the name and one quiet line.

### The reading column's one story: Activity, the reader's step and the comment box (#721, 2027-01-02)

Spec #715 ("`CommentThread` with event rows in the stream"), approved by Nikhil on the map's tickets (#688, #714).

- `src/components/arc/comment-thread/comment-thread.tsx`: two Lane props. `events` lists rows that aren't comments
  (what happened on a Request) as list items of their own among the comments, each before the top-level comment it
  names or after the last; with events and no comments the list shows instead of the empty line. `labels.list` names
  the list (default "Request comments", the name Lane gave it before), so the stream reads "What happened and what
  was said". Comments keep the thread's rows, `readOnly`, mentions and `renderTimestamp`; the composer is passed as
  null and the comment box sits outside the thread, pinned to the column's foot. `DEFAULT_REACTIONS` keeps
  upstream's formatting (the #715 review reverted a formatting-only change to it; hash updated).
- The event rows are Lane markup in `request-activity.module.css`, in the thread's own geometry (the icon in the
  avatar's column, Arc's row padding). Arc `Timeline` (`timeline.tsx`) no longer draws the Request's Activity, so its
  "1 update" day groups are gone from the column; the component stays installed (`motion-setup.test.ts` uses it).
- The step's actions after the stream are Arc `Button`s (`secondary`, never disabled) and the More menu is Arc
  `DropdownMenu`, as the Journey's were; the held buttons while the journey loads are Arc's button, unseen.
- `comment-thread.module.css` is untouched: the measure on comment bodies moves to `.thread article p`, so a row's
  own line keeps the column's width.
