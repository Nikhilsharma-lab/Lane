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
