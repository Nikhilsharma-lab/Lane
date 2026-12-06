# Change log: Build 4

Part of [the Arc source ledger](../arc-sources.md), which lists every part.

## Build 4 (#269): sidebar, account menu and New Project (2026-11-02)

- `src/components/arc/user-menu/user-menu.tsx`: a press outside the desktop panel only closes it (A16). The existing capture-phase outside handler now hands the press to Lane's `swallowPress` (`src/lib/outside-press.ts`), so the press, its click and its right-click menu never reach the page, as a dialog's backdrop does. A failed workspace switch (A111) says "Couldn't switch workspace." with Lane's own words for why (`failureWords`: offline, or "Check your connection and try again."), and a **Try again** row switches to the same workspace again; the workspace list's own load error and retry are unchanged. The phone sheet keeps its scrim.
- `src/components/arc/context-menu/context-menu.tsx`: optional `outsidePressOnlyCloses` (default false). With it, the outside handler listens in the capture phase and swallows the press the same way, so nothing underneath reacts and no other menu opens; Lane's Project menu in the sidebar opts in. Request-row menus keep upstream's reopen-at-the-new-point behaviour.
- `src/components/arc/blocks/workspace-sidebar/workspace-sidebar.tsx`: optional `membersLabel` (A113; default "Invite and manage members") and `onShowShortcuts` (A123), which adds a **Keyboard shortcuts** item with the ? cap after the help item, only on screens 640px and wider with a fine pointer. The account name gets a hover-only tooltip (the block's own Radix tip) when it is cut to "…" (A112). New Project's field is the installed Arc `input` (`hideLabel`, `appearance="plain"`, composed in Lane's `src/components/shell/project-name-field.tsx`), so a refusal shows through its `error` prop and the shared counter (`src/lib/character-count.ts`) through its `description` near the 80-character limit (A19, A110). That field's code is its own chunk, fetched once the page is idle and as the pointer or focus reaches New Project, so it stays out of the first load; until it arrives (or if it can't, offline from the start) the composer draws the same plain field with its error under it.
- `src/components/arc/blocks/workspace-sidebar/workspace-sidebar.module.css`: the composer's row box (border, fill, hover) is drawn by `::before` over the first grid row, so Arc input's error and counter rows open beneath it, under the typed text, without moving it. The New Project trigger's own text stays transparent on keyboard focus, so the label is drawn once (A17). With a fine pointer from 641px, the search and New Request icons sit on 28px-wide targets with no gap, and the account button's right padding narrows, giving the name that room (A112). Touch targets stay 44px.

## Build 4 fix round (#256, 2026-11-03)

- `src/components/arc/user-menu/user-menu.tsx`: the outside-press handler registers through Lane's `onOutsidePress` (`src/lib/outside-press.ts`): one window capture listener, asked for the newest open layer only, so the menu over the navigation peek closes first and the peek's own swallowing runs before any listener on the page (A15, A16). A switch failure offers Try again only when trying again can work (`worthRetrying`, `src/lib/failure-messages.ts`): never for a workspace that's no longer available; the list's and the switch's retries are one row (A111).
- `src/components/arc/user-menu/user-menu.tsx` and `src/components/arc/user-menu/user-menu.module.css` (Build 4 fix round 3, A111): the failed switch's **Try again** is Arc's small secondary `button` (its `button.module.css` classes) under the message, in place of a plain menu row, and stays a menu stop for the arrow keys; on the phone sheet it is 44px tall at the sheet's text size. The message shows Lane's words with typographic apostrophes (`curlyApostrophes`, `src/lib/failure-messages.ts`), as the menu's other copy has them.
- `src/components/arc/context-menu/context-menu.tsx`: with `outsidePressOnlyCloses`, the outside handler registers through the same `onOutsidePress` instead of a document capture listener. Without it, unchanged.
- `src/components/arc/user-menu/user-menu.tsx`: the trigger carries `data-account` (the sidebar moves focus to it) and its name span `data-account-name`, and `src/components/arc/blocks/workspace-sidebar/workspace-sidebar.tsx` finds it by that attribute (it measured `button > span:nth-child(2)`) to decide whether the name is cut (A112).

- `src/components/arc/tooltip/tooltip.tsx` and the `RailTip` in `src/components/arc/blocks/workspace-sidebar/workspace-sidebar.tsx`: a popup that takes focus (the ⌘K palette, the composer, the shortcuts dialog, a menu) removes an open tip at once and keeps it from opening while it has focus (`src/lib/popup-focus.ts`). Left showing under a resting pointer, the tip was Radix's top layer and took the popup's Escape.

## Build 4: the list's title filter and workspace search (#270, 2026-11-02)

- `src/components/arc/search-field/search-field.tsx`: optional decorative `icon` in place of the magnifier (A214). The Requests list's **Filter by title** field passes a funnel, so a magnifier always means workspace search. Without the prop the field is unchanged; no other prop, motion or behaviour changes.
- Workspace search (Licensed Pro `search-results` derivation, Lane files only): the results body is its own stacking layer so the recent-searches menu paints over the "Search in" cards (A23); a long recent search is cut with "…" and shows its full text in Arc `tooltip` on hover, wrapping on touch screens (A24); the preview column says nothing when there is nothing to preview, and on phones the sort row waits for a query (A229); Label dots and counts sit on their checkbox's first line (A230); result names add status and Project; a Request result highlighted on purpose loads its page ahead through the list's intent-prefetch hook.
- The Requests list toolbar's icon buttons are 44px on coarse pointers (A27), the size Arc's filter trigger already uses there.

### Timeline adaptation (2026-11-02)

- `src/components/arc/timeline/timeline.tsx`: official registry source; icon sizing and stagger use Lane tokens. Grouping, expandable rows and keyboard navigation retained. Existing history renders immediately on Request navigation; only new events reveal. Reduced motion also disables text/count fades.
- `src/components/arc/timeline/timeline.module.css`: official registry source; visual literals mapped to existing theme tokens; remove bottom scroll fade so content stays readable. Marker size and row spacing use smaller existing tokens to keep history compact.

### Comment thread integration and alignment (2026-11-02)

- `src/components/arc/comment-thread/comment-thread.tsx`: installed the complete official `https://uiarc.dev/r/comment-thread.json` source. Preserved upstream props and added `readOnly` to suppress unsupported mutations, `composer` for Lane's persisted form, and `renderTimestamp` for semantic LocalTime. Exported its existing avatar for that composer. Read-only display skips height observers and arrival motion; Lane continues to own drafts, optimistic comments and failed-post recovery. No replies, edit/delete, reactions, mentions or resolve operations were added to Lane.
- `src/components/arc/comment-thread/comment-thread.module.css`: mapped upstream values to existing theme tokens; preserved the enclosing thread, unboxed articles, avatar/text columns and inline composer/action row. Added a container breakpoint for the narrow split pane and invalid/touch field states. Replaces the earlier hand-styled comment cards and separate author row.
- Timeline row markers align to the first text line using font and marker tokens, text/time baselines align, and Lucide strokes match the pane's 1.75 weight. The header's read-only status value now centers its glyph with the label; its old icon-height variable only existed in the separate properties table.
- `src/components/arc/filter-toolbar/filter-toolbar.module.css`: the existing narrow-screen stacked layout also responds to the Requests filter container, preventing chip/count overlap when the split pane narrows the list. Comment and composer avatars share the same inset.

### Request pane reference review (2026-11-02)

Re-read all four requested reference sources and page-header's Radix composition.
`RequestPaneTabs` uses the same controlled Root/List/Trigger/Content primitives;
Overview, Journey, Activity and Conversation now select content rather than scroll
anchors. Inactive panels stay mounted. Full-page detail retains its original
reading order and one Journey loader. Removed Lane's repeated section rules in
the peek; kept the strip edge and Arc CommentThread's enclosing/composer borders.
Tab changes and frequent pane opening/replacement are immediate. Timeline row
padding and marker offset use space-3 together, making its vertical connectors
visible without changing event data. Source hashes record that CSS adaptation.

The Polar capture and preview-role decisions are indexed from DESIGN.md and
documented in `lane-tokens.md`; product theme values are unchanged.

## November 2 — Project deletion in the workspace sidebar

`src/components/arc/blocks/workspace-sidebar/workspace-sidebar.tsx` forwards an optional `onDeleteProject` callback into Lane’s ProjectContextMenu, excluding the built-in No Project filter. The adapter uses the installed Arc ContextMenu and Button for the visible actions trigger and the shared PermanentActionConfirmation for confirmation, pending and retry states. All added layout values reference the central theme.

## November 2 — Lane namespace and complete material tokens

Installed Arc component APIs and numeric appearance are preserved while CSS opacity, stacking levels, text-relative dimensions and icon strokes now consume Lane theme roles. The filter toolbar back-button animation consumes shared size/spacing tokens. Canonical values live under `--lane-*`; Arc compatibility hooks remain in the value-free bridge. Secondary accent, gradient and link ink now use the captured blue family instead of retired green values. No new component source or dependencies.

Updated source files:

- `src/components/arc/avatar/avatar.module.css`
- `src/components/arc/blocks/settings-command/settings-command.module.css`
- `src/components/arc/blocks/workspace-sidebar/workspace-sidebar.module.css`
- `src/components/arc/bottom-sheet/bottom-sheet.module.css`
- `src/components/arc/checkbox/checkbox.module.css`
- `src/components/arc/chip-group/chip-group.module.css`
- `src/components/arc/comment-thread/comment-thread.module.css`
- `src/components/arc/context-menu/context-menu.module.css`
- `src/components/arc/date-range-picker/date-range-picker.module.css`
- `src/components/arc/dialog/dialog.module.css`
- `src/components/arc/drawer/drawer.module.css`
- `src/components/arc/dropdown-menu/dropdown-menu.module.css`
- `src/components/arc/filter-toolbar/filter-toolbar.module.css`
- `src/components/arc/floating-button-group/floating-button-group.module.css`
- `src/components/arc/input/input.module.css`
- `src/components/arc/notification-center/notification-center.module.css`
- `src/components/arc/pagination/pagination.module.css`
- `src/components/arc/password-field/password-field.module.css`
- `src/components/arc/popover/popover.module.css`
- `src/components/arc/radio-group/radio-group.module.css`
- `src/components/arc/segmented-control/segmented-control.module.css`
- `src/components/arc/select/select.module.css`
- `src/components/arc/skeleton/skeleton.module.css`
- `src/components/arc/textarea/textarea.module.css`
- `src/components/arc/timeline/timeline.module.css`
- `src/components/arc/toast-stack/toast-stack.module.css`
- `src/components/arc/tooltip/tooltip.module.css`
- `src/components/arc/user-menu/user-menu.module.css`
- `src/components/arc/filter-toolbar/filter-toolbar.tsx`

### Release integration with Build 3 (2026-11-03)

Filter toolbar retains Build 3 lazy motion elements while using the approved Lane size tokens. Workspace sidebar retains the combined upstream performance and Project action changes. Local hashes record those merged adaptations.

The new Timeline and CommentThread use `m.*` under the existing strict LazyMotion boundary, retaining their public APIs, token motion and behavior without restoring the full Motion feature bundle. A rendered-provider regression test covers both.

### Merge of main's palette and Request pane into Build 4 (2026-11-03)

The local hashes for `workspace-sidebar.tsx` and `workspace-sidebar.module.css` now record the combined files: Build 4's `membersLabel`, `onShowShortcuts`, account-name room and New Project field sit alongside #326's `onDeleteProject` and Lane theme tokens. Lane's Project menu passes `outsidePressOnlyCloses` to both its right-click menu and its visible actions button, so the A16 swallowing covers the new Delete Project item too. The New Project composer's `::before` box sits on `--lane-layer-underlay` instead of a literal `-1`, as #326's theme contract requires. Because #326's focus wash is opaque, the New Project trigger's keyboard-focus fill moves from the trigger (which lies over the label) to that `::before` box beneath it, so A17's single "New Project" label stays visible. No component API, visual value or motion behaviour is added.

### Build 4 fix round 5: typographic apostrophes (2026-11-05)

The local hash for `workspace-sidebar.tsx` records one copy change: New Project's failure message reads "Project couldn’t be created. Try again." with a typographic apostrophe, as Lane's other copy now does.
