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

### The list's toolbar, status menu, group headers and empty lines (spec #715, #717, 2026-12-30)

- **The status menu.** The status pills (`ChipGroup`, its measuring copy and the "N more" `DropdownMenu`) become one
  Arc `DropdownMenu` at every width (`tasks/status-menu.tsx`). Its trigger is Arc's ghost `Button` (`sm`, `plain`
  morph) passed as the documented `trigger`: the view's glyph, its whole name, the count (bare, `--text-muted`, heard
  in words through a visually hidden "N Requests") and Lucide's `ChevronDown`. The items keep the glyph as `icon`,
  `checked` (Radix's `menuitemradio`, A29) and the check as `trailingIcon`; every other item passes an empty
  `trailingIcon`, so the counts line up.
- **`dropdown-menu.tsx` and `.module.css` (adaptation):** an item gains an optional `hint` (a string or number),
  drawn as muted tabular text at the row's end before the trailing icon and read with the label, as Arc FilterMenu's
  option `hint` is. Items without one are unchanged.
- **`filter-toolbar.tsx` (adaptation):** `FilterMenu` gains `triggerVariant` (`"secondary"`, the default, or
  `"ghost"`) for the popover presentation's trigger, so Add filter draws no border beside the toolbar's other
  borderless icon buttons. The morph presentation is unchanged.
- The toolbar's icon buttons are Arc's ghost `Button` (`sm`) at `--toolbar-icon-size`, each with a Lucide glyph of
  its own: `Type` for the title filter (A214: never a magnifier), `ListFilter` for Add filter, `SlidersHorizontal` for
  Display, then a 1px `--border` divider, `Columns2` for the preview and `ChartNoAxesColumn` for the list summary.
- Group headers and empty lines change no Arc file: the header's bar goes (the button is transparent at rest, with the
  hover fill as before) and its count is a bare `--text-muted` number beside the name; the list's empty line passes a
  `className` to Arc's `EmptyState` whose icon box, and a status glyph in it, draw `--text-muted`.
