# Change log: workspace search, Settings Command and October fixes

Part of [the Arc source ledger](../arc-sources.md), which lists every part.

### 2026-10-18 Search and property control consistency

- `src/components/arc/search-field/search-field.tsx` and `src/components/arc/search-field/search-field.module.css` add an optional accessible `hideLabel` presentation. Workspace search now uses this component, including its padded input shell, clear action and focus behavior, instead of duplicating its markup.
- `src/components/arc/segmented-control/segmented-control.module.css` consumes shared segment material and geometry roles. Lane maps these to Supabase's text-tone segmented ToggleGroup, tiny size, at the existing pinned commit: transparent outer frame, 1px track inset, 26px items, accent selection without an additional border or shadow. Arc's shared-layout animation and keyboard behavior are unchanged.
- `src/components/arc/badge/badge.tsx` and `src/components/arc/badge/badge.module.css` add `appearance="control"` for read-only Request properties. It composes the existing small secondary Button classes, including icon sizing, while remaining a noninteractive span. Regular badges are unchanged.
- `src/components/arc/button/button.module.css` excludes read-only property spans from pointer hover/pressed treatments. Their material, geometry and typography use the same rules as interactive property buttons.

Source: [Supabase ToggleGroup](https://github.com/supabase/supabase/blob/64a6aa908594975646d157def9e7a74940634d8f/packages/ui/src/components/shadcn/ui/toggle-group.tsx) and [Toggle](https://github.com/supabase/supabase/blob/64a6aa908594975646d157def9e7a74940634d8f/packages/ui/src/components/shadcn/ui/toggle.tsx). Since 2026-10-22 the values live in `src/styles/theme.css` and the role mapping in `src/styles/theme-bridge.css` (see `theme-file.md`).

### 2026-10-18 Rich workspace search

Licensed Arc Pro Search Results source was retrieved through Arc MCP and its reference interactions inspected at https://uiarc.dev/components/blocks/search-results. `src/components/shell/workspace-search-results.tsx` (with its siblings `workspace-search-results-model.ts`, `workspace-search-results-rows.tsx`, `workspace-search-results-facets.tsx`, `use-workspace-search-results-labels.ts` and `use-workspace-search-results-view.ts`) and `src/components/shell/workspace-search-pane.module.css` adapt the block's facets, active-filter chips, highlighted results, shared-layout selection cursor, keyboard listbox, recent-query menu, count animation and responsive preview. `workspace-search-pane.tsx` retains Lane's authenticated, abortable GET search controller. Real Requests/Projects and validated status/type/created-date filters replace demo documents, people, teams and edited dates. No simulated timings or fixture data are used in product search. All visual values resolve through the shared Supabase token mapping.

Official Bottom Sheet was installed from https://uiarc.dev/r/bottom-sheet.json, preserving the existing motion-token files:

- `src/components/arc/bottom-sheet/bottom-sheet.tsx`: shared icon sizing; optional Radix `onCloseAutoFocus` hook for controlled previews without a trigger. Arc's detents, drag resistance, interruption, keyboard handling and reduced-motion logic remain intact.
- `src/components/arc/bottom-sheet/bottom-sheet.module.css`: surface, scrim, dimensions, typography and border literals map to existing shared tokens. Gesture geometry remains runtime-driven.

Upstream Search Results source fingerprints retrieved for this adaptation:

- `search-results.tsx`: `cd084d8adaec5b5e0542c7557f35b1e7021d0cc701b76a7fd8e969f3a7eb2c89`
- `search-results.module.css`: `deb55aeb9ee6233b80fc2b5b9b792023bfc40430d78b07b05064e6d689af4425`

2026-10-18: `src/components/arc/blocks/workspace-sidebar/workspace-sidebar.tsx` now renders Lane’s shared `ProjectMarker`. The existing ID-to-tone mapping and hollow No Project marker are unchanged; Intake, Request rows/detail, and search reuse the same marker.

### 2026-10-18 Settings Command

Licensed Arc Pro Settings Command retrieved through Arc MCP. `src/components/arc/blocks/settings-command/settings-command.tsx` extracts its command palette, highlighted matching, keyboard selection and morph animation. `src/components/arc/blocks/settings-command/settings-command.module.css` maps its palette styling to the theme file's names (`--spacing`, `--border-width`, `--weight-medium`; renamed from the retired `--sb-*` names on 2026-10-22, #91). Its result corner reads `--corner-command-result`, a ratio of tweakcn's `--radius` (9px at 0.5rem, as before), so the corner slider moves it too. Lane adds accessible search labeling and availability metadata. The application adapter and catalog retain its navigation/search pattern, replace demo data with permission-filtered settings, and route to existing Profile/Members pages. Stock save timers and demo controls are not used. Coming soon panels perform no mutations. Pro source is licensed for Lane only.

Settings composition correction: the Lane adapter now adapts the full block's bounded frame, full-width header/search, 208px icon navigation, continuous section scroller, scroll tracking, 620px section measure and two-column setting rows. Dimensions map to the existing Supabase spacing tokens. Account and organization actions open supported Clerk modals rather than nesting a second navigation system. Existing role/theme immediate saves remain; the stock demo save bar is intentionally omitted because these settings do not share an atomic persistence operation. Future settings are one section, with subgroup headings beneath it.

2026-10-18 Vercel layout correction: user-authorized read-only inspection of signed-in Vercel team General and Account Settings informed the Lane adapter's full-viewport shell, centered content column and filled bordered cards with separate help/action footers. `settings-card.tsx` is a structural wrapper; actual controls remain Arc. Visual values remain Supabase tokens, not copied Vercel colors. Each navigation destination shows one panel; future entries remain grouped in Coming soon with disabled Arc buttons. Role/theme preserve immediate saves and Clerk retains account/organization authority. This supersedes the bounded frame and continuous-scroller description above. The licensed command-palette source and motion remain unchanged.

2026-10-20 dropdown audit: `src/components/arc/filter-toolbar/filter-toolbar.module.css` now consumes the shared menu padding, row height, item padding and gap hooks used by Select and DropdownMenu. Right-hand checkmarks and keyboard behaviour are unchanged. Request popover adapters use the same hooks, with separate shared form spacing for Add Project and Add link.
The same audit maps `src/components/arc/user-menu/user-menu.module.css` panel inset and action-row padding/gap to those menu hooks; account header, theme controls and workspace selection semantics remain unchanged.

### October 20 — comparison menu anatomy

`src/components/arc/select/select.tsx` adds opt-in `indicatorPosition="left"` and an option `trailing` slot. `src/components/arc/select/select.module.css` aligns the selection mark left and trailing comparison symbols right using the existing accent token. Defaults and Radix keyboard/focus behaviour remain unchanged. Metric search composes the installed Arc Popover, Input and Button with the shared Request picker spacing.

### October 21 — unused components removed

Nothing in Lane imported these installed Arc sources, so they were deleted with their ledger entries: `calendar` (`calendar.tsx`, `calendar.module.css`; the measurement dialogs use the Arc Date Range Picker), `sortable-data-table` (`sortable-data-table.tsx`, `sortable-data-table.module.css`) and the `notification-center` component (`notification-center.tsx`). `notification-center.module.css` stays: the notifications popover uses its styles. The install notes above are kept as history.

### 2026-10-21 — unavailable menu items say why

`src/components/arc/context-menu/context-menu.tsx` adds an optional item `description`. A disabled item with a description shows it under its label and stays focusable with `aria-disabled` and `aria-describedby`, so arrow keys and screen readers reach the reason; selecting it does nothing. Items without a description keep upstream's native `disabled`. `src/components/arc/context-menu/context-menu.module.css` dims only that item's icon and label, keeps the reason in secondary text, and wraps it at a fixed measure. The Request row menu uses it for a Pick up that isn't ready yet.

### 2026-10-24 Project composer completion focus (#172)

Re-read the licensed official `workspace-sidebar` source and its keyboard/API guidance through authenticated Arc MCP. The existing Lane asynchronous composer in `src/components/arc/blocks/workspace-sidebar/workspace-sidebar.tsx` now keeps focus ownership across submission, success restoration and delayed error/open focus. Focus moving to another control or browser history invalidates the old work; disabling submit and temporarily leaving body active does not. Cleanup cancels its animation frame, so a remount cannot revive it. Ordinary successful completion and Escape cancellation still restore New Project; a failed create still retains its draft and inline error. No public props, copy, visual values, layout or motion changed. The adaptation follows the actual local-app held-response regression where a saved Project moved focus away from a newer Search field; the upstream source hash is retained and only the local hash is updated.

### 2026-10-25 Mark Done Undo observation (#174)

Official Arc toast-stack docs/MCP and registry were re-read before adapting `src/components/arc/toast-stack/toast-stack.tsx`. Upstream exposes toast/update/dismiss/count, but no per-toast identity/action observation. Lane adds the readonly `useToastStackState` hook over the existing provider store's subscription and stable snapshot. It exposes public toast options, IDs and action callbacks; it adds no queue mutation, timer, action runner or render behavior. `useToastStack` retains its existing API and count-only subscription. The Undo owner observes every actual store commit, including equal-count action removal/replacement, and checks matching ID/callback again at invocation. Existing expiry pauses, dismissal/swipe, action-update version handling, motion and plain morph remain unchanged. Only the local source hash changes; the installed upstream hash is retained.

### 2026-10-26 main #195 compatibility

The workspace-sidebar local hash now records the combined file: main's Viewer compose
restriction and first-run help alongside #172's asynchronous Project focus ownership.
Both adaptations and the original upstream hash remain. The compatibility edit adds
no component API, visual value, timer or motion behavior.

### 2026-10-26 Same-ID toast restoration during exit (#175)

Official Arc toast-stack docs/MCP and current registry source were re-read before this correction (registry TSX SHA-256 `ba422f5d6e330c49b9f2a110af7cf91e46e20697490ef7f103909e982adde49a`; installed upstream provenance is retained). An actual-component browser reproduction showed that Not yet restoring a Done toast during its exit reused the exhausted remaining timer because the new queue entry restarted its version at zero. Its retained element also kept the exit's imperative inert attribute. The timer reset/restart now observes the existing queue sequence, and a present item reapplies its current hidden/inert state. Toast ID/action ownership, version updates, lifetimes, hover/focus/visibility pauses, exit animations, reduced motion and the public API are unchanged. No speculative animation-completion rewrite is included: a controlled timer-only probe kept the toast visible but inert, isolating the two required changes.

The existing Mark Done browser suite now exercises Not yet during the actual observed inert exit, then checks a unique visible/focusable Undo and executes the existing one-shot Undo case. The quota-bound actual-component diagnostic uses real timers and actual Arc/theme source: before expiry, during exit, fully expired and reduced-motion phone restoration passed. This is renderer evidence, separate from the remaining retained-workspace #175 lifecycle acceptance.

### 2026-10-29 Adaptive popup (#263)

Lane's dialogs go through one adaptive popup, `src/components/popup/adaptive-dialog.tsx`: Arc `dialog` at 640px and wider, Arc `bottom-sheet` under 640px (loaded only on a phone). Arc Pro `sheet-stack` is not used: Arc documents it for nested drill-down flows, and its springs bounce. The Arc `bottom-sheet` documentation was read through Arc MCP before this adaptation.

- `src/components/arc/bottom-sheet/bottom-sheet.tsx`: exports `BottomSheetContent`, the sheet's layers under a Radix Dialog root the caller owns, so one root (with its Trigger and Close) shows either a dialog or the sheet; `BottomSheet` renders through it unchanged. Optional `layout` ("fit" sizes the sheet to its content up to the largest detent; "composer" hands the body's height and scrolling to the Request composer), `contentProps` (more Radix Content props; focus and outside-press handlers run before the sheet's own) and `confirmDismiss` (a drag that would dismiss springs back when it returns false, so the popup can ask "Discard what you typed?"). Detents, drag, interruption, keyboard handling, motion presets and the reduced-motion branch are unchanged.
- `src/components/arc/bottom-sheet/bottom-sheet.module.css`: the "fit" and "composer" layouts, theme values only.
- `src/components/arc/context-menu/context-menu.tsx`: a menu target that takes focus itself (a Requests grid row) gets focus back when the menu closes, instead of the link pressed inside it (walk A211). Targets that don't take focus keep upstream's behaviour.
