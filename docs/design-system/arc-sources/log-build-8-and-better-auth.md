# Change log: Build 8 and Better Auth

Part of [the Arc source ledger](../arc-sources.md), which lists every part.

### Build 8.1: Settings headings over row groups (#287, 2026-11-17)

Licensed Arc Pro [`settings-page`](https://uiarc.dev/components/blocks/settings-page) and [`settings-command`](https://uiarc.dev/components/blocks/settings-command) read through Arc MCP. The settings card (title, description, footer, action) is replaced by Lane's row group composition in `src/components/settings/settings-group.tsx` and `settings.module.css`, after `settings-page`'s `Group` and `settings-command`'s `Row`: `SettingsGroup` (an optional small label and a line under it, over the rows), `SettingsRow` (label and hint on the left, the control on the right; an optional leading avatar), `SettingsRowList` (named `ul` of rows for people, invitations and invoices) and `SettingsBlock` (content under the rows: alerts, forms, lists). There is no footer slot. Controls inside stay Arc (`button`, `select`, `segmented-control`, `radio-group`, `input`, `alert`, `badge`). This supersedes the 2026-10-18 card and footer description above. Adaptations, all on theme names:

- Rows sit in one bordered box on `--surface` with `--radius-surface` (the ticket's "bordered row group"); Arc's `Group` draws rows with hairlines and no box. Hairlines between rows are `--border-subtle`, as Arc's.
- The section heading is `--text-xl` medium, the largest type in the content (D23); Arc's pane heading is `--text-base`. Group labels keep Arc's small secondary label (`--text-sm`, medium, `--text-secondary`).
- Row hints keep Settings' current `--text-sm` and `--text-secondary`, not Arc's `--text-xs` and `--text-muted`, so today's sizes and colours stay.
- Arc's save bar, `Switch` rows, section-pane motion and gliding nav highlight are not used: Lane's settings save on change, and the frame's own navigation is unchanged. (Settings → Metrics' Standard metric switches, #531, later installed Arc `switch` as a row's control; see the #531 entry.)
- Recorded functional gap: Billing's "How Free Requests work" is a native `details`/`summary` styled as a row (chevron on `--duration-fast`, none under reduced motion, keyboard ring drawn inside the box). Arc's `accordion` is built on Radix Accordion and would add a new Radix dependency to every Settings page's first load for one fold.
- Coming soon rows carry Arc `badge` (`size="sm"`) instead of a disabled Arc `button` (D24).

### Build 8.2: Members, Metrics and getting around Settings (#288, 2026-11-17)

Licensed Arc Pro [`team-members`](https://uiarc.dev/components/blocks/team-members) and [`invite-people`](https://uiarc.dev/components/blocks/invite-people) read through Arc MCP, with the accepted Members prototype (#322/#325, design A, stacked groups) that adapted them. No Arc source file changes; Lane composes Arc components on the #287 row groups:

- Members (`src/components/settings/workspace-members-view.tsx` with its parts `workspace-members-view-rows.tsx` and `workspace-members-view-invite-form.tsx`, `members.module.css`): team-members' search head (Arc `search-field` beside the one primary action), its identity rows (Arc `avatar` `sm`, name, address, the role on the right as Arc `select` or `badge`) and its pending rows with Revoke, laid out as `SettingsGroup`/`SettingsRow` so they match every other section. Its chip input, bulk paste, seat meter, flight animations, last-active column and in-row remove are not used: Lane invites one person at a time (invite-people's form, footer and feedback, reduced to one address and Arc `radio-group` for the role), and removal stays in Clerk. Search matches a person's shown name or address, as team-members does. Counts beside the group labels are `--text-xs` tabular `--text-muted`, hidden from assistive technology (the list names itself).
- Invite people opens Lane's adaptive popup (Arc `dialog`, Arc `bottom-sheet` on a phone, #263). The address is Arc `input` at full width with its problem through `error` (D26, D27); Cancel is `secondary`, as in Lane's shared confirmation.
- "What each role can do" (`role-guide.tsx`) follows Arc Pro `roles-permissions`' role-by-permission matrix as a read-only semantic table (`th scope`), its editable grants, duplication and save bar left out (#325). It folds in a native `details`/`summary` styled as Billing's "How Free Requests work" (#287's `.fold`), for the same reason recorded there (Arc `accordion` would add Radix Accordion to Settings); one later decision covers both. The table scrolls in its own focusable region with a sticky first column on `--surface`.
- A failed change on a row (Role, a person's role, an invitation) is Arc `alert` (`danger`) with a `secondary` Try again under the row's hint (`SettingsRowFailure`, `.rowFailure`).
- An Admin's own row shows their role as a disabled Arc `select` trigger, described (`aria-describedby`) by "Your own role can’t be changed here. Ask another Admin to change it." under the row's hint, on that row only. It serves #325's self-role protection (the server refuses it too); a greyed control says why in text, as Build 6's greyed Pick up does. The paid-seat confirmation's Cancel is `secondary`, as in Lane's shared confirmation (story 34's reasoning).
- Metrics, Add metric's guide (story 34): Cancel (`secondary`) beside the step's primary on both steps, the last one "Add metric"; Back (`ghost`) at the start of step 2. "Add how it's counted" (a metric saved without a definition, Members and Admins, on the list and its page) is a text button in `--link-ink` that opens the same guide in Lane's adaptive popup, asking only the questions that measure in the metric's unit; once saved the definition is read-only (#318) and the server refuses to replace it.
- Metrics: Archive's message is Arc `toast-stack` with Undo through Lane's `offerUndo` (as Remove reviewer); Merge uses Lane's shared permanent-action confirmation (Arc `dialog`, `danger` confirm, focus on Cancel). Metric names in the list take `--link-ink` (D33).
- Search landing (D21): the row is washed in `--accent-subtle` for eight standard durations, held then faded on `--ease-standard` (a step under reduced motion); from the keyboard a row with nothing focusable inside draws the shared focus outline inside its group box (negative offset, as `.fold`).
- Loading (D22): the frame's placeholders are row-group shapes in `--skeleton-fill` around Arc `skeleton` lines, inside Lane's `Placeholder` (Build 2 timing).

### Better Auth increment 4: the code step (#377, 2026-11-22)

The six code boxes on Lane's own sign-in, confirmation and reset screens are the official free [Arc OTP input](https://uiarc.dev/components/blocks/otp-input) block, read through Arc MCP and installed with the shadcn CLI from `https://uiarc.dev/r/otp-input.json` (spec #376 and ticket #377 name it). The registry item has no version field, so the ledger records it by source URL and SHA-256. The CLI wrote the TSX byte for byte from the registry and dropped the CSS file's opening comment, so the CSS's recorded upstream hash is the file the CLI wrote. The CLI's rewrites of `motion-tokens.ts` and `lib/motion-tokens.ts` were reverted, so Lane's motion scale stays, and `package.json` and the lockfile are unchanged. API, paste across the boxes, `one-time-code` on the first box, keyboard operation and reduced-motion branches are unchanged:

- `src/components/arc/otp-input/otp-input.tsx`: `motion.*` becomes `m.*` (Build 3, `LazyMotion`); the error shake's 0.36s becomes `motionTokens.duration.standard * 1.8`, the same length on Lane's scale.
- `src/components/arc/otp-input/otp-input.module.css`: pixel gaps, paddings and box sizes become `--space-*` steps (or `calc` multiples of `--space-1`), `1px` borders `--border-width`, weight 500 `--weight-medium`, opacity .48 `--lane-opacity-disabled`, the ring's layer `--lane-layer-raised`, and the invalid box's colour mix Input's `--input-error-background`. Under forced colours the focus outline takes `--focus-outline-width` and `--focus-outline-offset` in the current colour, and the `CanvasText` text colour is dropped: forced colours already paint the box's text in the system colour.

### The date picker's first month, as a lazy initializer (#461, 2026-12-06)

- `src/components/arc/date-picker/date-picker.tsx`: the month state starts from `useState(() => monthStart(value ?? new Date()))` instead of `useState(monthStart(value ?? new Date()))`, so `new Date()` isn't called during render (oxlint's `react-hooks/purity`). React reads an initial state once either way, so the picker still opens on the value's month, or this month when empty.

### Spec #523: Standard metric switches in Settings → Metrics (#531, 2026-12-07)

Settings → Metrics' "Standard metrics" group (#510, variant A) has one switch per Standard metric: the official free [Arc Switch](https://uiarc.dev/components/switch), read through Arc MCP. Its two files were written byte for byte from the registry item `https://uiarc.dev/r/switch.json` (the recorded upstream hashes), without the shadcn CLI, so the CLI could neither rewrite `motion-tokens.ts` and `lib/motion-tokens.ts` nor add an unpinned `@radix-ui/react-switch`. Each switch is a `SettingsRow`'s control, named (`aria-label`) after its Standard metric; it saves on change, as Lane's settings do. API, keyboard operation (Space and Enter) and the reduced-motion branch are unchanged:

- `src/components/arc/switch/switch.tsx`: `motion.span` becomes `m.span` (Build 3, `LazyMotion` strict, where `motion.*` throws).
- `src/components/arc/switch/switch.module.css`: the 42 × 24px track becomes `calc(var(--space-1) * 10.5)` × `--space-6`, its 3px padding `calc(var(--space-1) * 0.75)`, the 18px thumb `calc(var(--space-1) * 4.5)` (the same sizes, so the TSX's 18px travel still lands), opacity .5 `--lane-opacity-disabled`, and the fill's z-index -1 `--lane-layer-underlay`. Upstream's `outline: none` on `:focus-visible` stays; the foundation's `!important` keyboard ring still draws round the switch.
- `package.json` pins `@radix-ui/react-switch` to `1.3.7`, past pnpm's release-age limit. Like `react-checkbox@1.3.11` and `react-tabs@1.1.21`, 1.3.7 uses the copies of Radix's shared parts (primitive, context, compose-refs, controllable state, use-size) that Dialog, Select and Checkbox already ship, so it adds one package; 1.4.x brings newer copies of all of them.

### Spec #562: an Original Request row keeps its own `aria-expanded` (#564, 2026-12-10)

- `src/components/arc/context-menu/context-menu.tsx`: a target whose role takes no expanded state (a Requests grid row) keeps its own `aria-expanded` instead of losing it to the trigger props. An Original Request row says whether its follow-ups show; rows without one leave it out, as before. This narrows the plan item 2.4 adaptation in [Motion, shell and verification](adaptations-motion-shell-and-verification.md).

### Settings → Metrics' two sections (2026-12-12)

- Settings → Metrics no longer uses Arc `switch`: Nikhil removed the Standard metric switches (#531) when the page became
  Standard metrics and Custom metrics. Each Standard metric is now a `SettingsRow` whose control is Arc `button`
  (`variant="secondary"`, `size="sm"`, "Add"), as other Settings rows' actions are. `src/components/arc/switch/` and its
  pinned `@radix-ui/react-switch` stay installed, unchanged and unused, with their adaptations above; no Arc source file
  changes.
- `SettingsGroup` takes an optional `action`, one button for the whole group at the end of its label's line (Arc
  Pro's `settings-page` Group has no header action; this follows its `plan` row's text-left, action-right layout).
  Custom metrics' Admin-only "Add metric" sits there, so the card starts with the first metric (Nikhil, #587 review).

### Settings → Notifications (#624, 2026-12-14)

- Arc `switch` is used again, unchanged, with its adaptations above: Allow notifications and All activity are each a
  `SettingsRow`'s control, named (`aria-label`) after the row, saving on change. No Arc source file changes.
- `SettingsRow` takes `variant="switch"`: at 480px and narrower, where other rows stack their control under the label,
  a switch row keeps two columns, so the switch stays at the row's right, as in a phone's own settings (#616). The rule
  is in `settings.module.css` on Lane tokens only.
- Send to is Arc `select` with a secondary small Arc `button` trigger, as Profile's Role row is.

### The @ picker in comments (#623, 2026-12-14)

- Gap: Arc `comment-thread` has its own @ combobox, but it inserts names, not ids, and Lane's comment box is its own
  `CommentForm` (`comment-form-contract.test.ts`). So the picker is hand-made in `comment-form.tsx` and
  `use-mention-picker.ts`: the textarea is the combobox (`role="combobox"`, `aria-autocomplete="list"`,
  `aria-expanded`, `aria-activedescendant`), with a `listbox` named "People" of `option`s under it. Arrow keys move
  and wrap, Enter or Tab picks, Escape closes only the list. A pointer press keeps focus in the box.
- It borrows Arc's own look and adds no CSS: `comment-thread.module.css`'s `suggestions` and `suggestion` classes
  (the selected option's fill included) and `CommentThreadAvatar`. A posted mention uses that file's `mention` class.
  No Arc source file changes.

### Every field at 16px on phones (#632, 2026-12-15)

- `src/components/arc/input/input.module.css`, `src/components/arc/textarea/textarea.module.css`,
  `src/components/arc/password-field/password-field.module.css` and `src/components/arc/search-field/search-field.module.css`:
  the typed text reads `--text-field`, as upstream does today, in place of `--text-sm`. The theme file holds it at 14px,
  and at 16px in its one device rule (`@media (max-width: 640px), (pointer: coarse)`), so iOS never zooms the page on
  focus. The rest of each file keeps its earlier adaptations, so the upstream hashes stay those of their install.
- `src/components/arc/comment-thread/comment-thread.module.css`: the composer `.field` reads `--text-field` too (upstream
  inherits the thread's 14px), and its own `(pointer: coarse)` 16px line is gone, so a phone with a fine pointer gets
  16px as well.
- `src/components/arc/blocks/settings-command/settings-command.module.css`: the Settings Command input reads
  `--text-field` in place of `--text-sm`.
- The page-level 16px rules in `auth.module.css`, `profile-account.module.css` and `workspace-rows.module.css` are
  deleted: the fields now get it from the theme.

### Spec #631: the sidebar's foot and its Report a bug row (#637, 2026-12-15)

Approved 2026-12-14 (#599, `DESIGN.md` Approvals): the Pro `workspace-sidebar` block gains a foot under its scrolling
list, holding one action. Lane passes the "Report a bug" row there only while Bug reports are on.

- `src/components/arc/blocks/workspace-sidebar/workspace-sidebar.tsx` (local SHA-256 `a6b2a5cebd68a283f935671d4b65550083aab9e70497791a1bd578b4272b751c`): a new optional
  `footAction` prop (`label`, `icon`, `badge`, `onSelect`). When given, a `.foot` after `.scroll` holds one button
  drawn as the block's own `.row`, `.lead`, `.name` and `.trail`, wrapped in the block's `RailTip`, so the rail shows
  the icon with its tooltip and the badge folds away with the names. It is inside the `nav`, so the phone drawer (and
  Lane's peek panel) shows it at its foot. Without `footAction` the block renders as before.
- `src/components/arc/blocks/workspace-sidebar/workspace-sidebar.module.css` (local SHA-256 `89dc6c83b1da1aa6ce8d5166ebed7f0bbf74e910ddba155bc280e81b1829c522`): `.foot`,
  a fixed (`flex: none`) row grid under the list with a `--border-width` top rule in `--border`, padded on the list's
  own `--space-1` steps.
- Lane's row (`src/components/shell/sidebar-view.tsx`) uses Lucide `Bug` and Arc `badge` (`size="sm"`, neutral) for
  "Beta". The popup it opens is Lane's one popup (`@/components/popup/adaptive-dialog`) with Arc `textarea`, `alert`,
  `button` and the toast stack, all unchanged.

### Spec #631: Lane's sizes and spacing, and Arc's two retired spacing names (#634, 2026-12-15)

- Sizes and spacing changed only in `src/styles/theme.css` (#618's Compact sizes and Tight spacing, with touch sizes in
  the one device rule). No Arc component file changed for them: Arc reads the bridged names.
- `src/components/arc/foundation.css` (local SHA-256 `40c26450b1e868cbef3964917fe946989672980e0d7494a8123bdf5783ae1a6c`):
  `--space-20` and `--space-24` are taken out of upstream's `:root` and `data-arc-density` declarations, because
  Lane retired both names. The bridge no longer defines them, and no Lane or Arc file read either; Lane's two uses
  (the metric chart's height and the metric popup's scroll padding) moved to `--space-16`. Recorded in the
  foundation's entry in [Component adaptations](adaptations-components.md).
