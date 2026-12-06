# Change log: Linear preview and toolbar follow-ups

Part of [the Arc source ledger](../arc-sources.md), which lists every part.

## 2026-10-08 Linear primitives preview

The approved Requests/sidebar preview uses verified Linear Light/Dark visual values through optional Arc token hooks. Existing production and Geist consumers retain their fallbacks. `data-ui-state-contract="semantic"` replaces the Geist-specific state selector only in opt-in previews; `data-ui-surface="floating"` gives portalled menus their own sourced context. React APIs, animation timing, routing and action behaviour are retained. See `linear-primitives-2026-10-13.md` for source evidence and deliberate mappings.

Changed Arc files in this increment:

- `src/components/arc/avatar/avatar.module.css`: optional presence-decoration shadow hook, disabled in the preview.
- `src/components/arc/badge/badge.module.css`: optional pill metrics and separate neutral label/coloured glyph roles.
- `src/components/arc/button/button.module.css`: shared semantic state opt-in and optional sourced geometry/no-shadow hooks where needed; defaults preserve existing consumers.
- `src/components/arc/chip-group/chip-group.module.css`: shared semantic state opt-in and optional sourced geometry/no-shadow hooks where needed; defaults preserve existing consumers.
- `src/components/arc/filter-toolbar/filter-toolbar.module.css`: shared semantic state opt-in and optional sourced geometry/no-shadow hooks where needed; defaults preserve existing consumers.
- `src/components/arc/pagination/pagination.module.css`: shared semantic state opt-in and optional sourced geometry/no-shadow hooks where needed; defaults preserve existing consumers.
- `src/components/arc/popover/popover.module.css`: optional floating border width and sourced menu height. Existing motion is unchanged.
- `src/components/arc/popover/popover.tsx`: adds a semantic floating-surface marker for scoped portal theming; no event or state logic changes.
- `src/components/arc/segmented-control/segmented-control.module.css`: shared semantic state opt-in and optional sourced geometry/no-shadow hooks where needed; defaults preserve existing consumers.
- `src/components/arc/select/select.module.css`: shared semantic state opt-in and optional sourced geometry/no-shadow hooks where needed; defaults preserve existing consumers.
- `src/components/arc/select/select.tsx`: adds a semantic floating-surface marker for scoped portal theming; no event or state logic changes.
- `src/components/arc/user-menu/user-menu.module.css`: shared semantic state opt-in and optional sourced geometry/no-shadow hooks where needed; defaults preserve existing consumers.
- `src/components/arc/user-menu/user-menu.tsx`: adds a semantic floating-surface marker for scoped portal theming; no event or state logic changes.
- `src/components/arc/blocks/workspace-sidebar/workspace-sidebar.module.css`: shared semantic state opt-in and optional sourced geometry/no-shadow hooks where needed; defaults preserve existing consumers.
- `src/components/arc/context-menu/context-menu.tsx`: adds a semantic floating-surface marker for scoped portal theming; no event or state logic changes.
- `src/components/arc/context-menu/context-menu.module.css`: optional floating border width and sourced menu height. Existing motion is unchanged.
- `src/components/arc/checkbox/checkbox.module.css`: optional drawn-square size and radius; the hit area remains independent.
- `src/components/arc/floating-button-group/floating-button-group.module.css`: shared semantic state opt-in and optional sourced geometry/no-shadow hooks where needed; defaults preserve existing consumers.

### 2026-10-08 optional nested Request menus

The live Arc MCP `context-menu` and `dropdown-menu` references were checked before this extension; neither supplies nested item data. The existing Arc ContextMenu now accepts optional `children?: ContextMenuItem[]`, `separatorBefore?: boolean`, and `shortcut?: string` on items. Shortcuts are display hints; the caller owns registration. Existing flat menus keep their documented API and Arc pointer-origin scale/fade, shared highlight, and reduced-motion branch.

- `src/components/arc/context-menu/context-menu.tsx`: each submenu retains the Arc panel and item composition. Hover, click, and ArrowRight enter; ArrowLeft or Escape returns to its parent; Escape at the root and Tab dismiss and restore the originating control. Checked leaves use `menuitemcheckbox` and `aria-checked`, preserving the visible check with a custom icon. Panels flip at edges and replace the parent with a Back row when two panels cannot fit. Outside presses and viewport changes dismiss the entire tree; internal scrolling and submenu presses stay inside it. Focus return supports an existing interactive descendant when the context target is a non-focusable Request row. Exiting panels cannot invoke actions. Context-menu events inside an open portal are contained, so an inner property menu cannot open its outer Request-row menu through React event bubbling. Generic row wrappers keep their existing semantics; only compatible trigger roles receive aria-expanded. This adds no Request mutations or application-level shortcut registration.
- `src/components/arc/context-menu/context-menu.module.css`: optional separator, shortcut, check and submenu affordances use existing semantic tokens. The original flat label truncation, touch target, colour and motion rules remain.

`src/stories/context-menu-nested.stories.tsx` exercises actual nested menu interaction and narrow-viewport navigation. Application use is opt-in; the Linear Requests review supplies any illustrative values locally.

### 2026-10-08 responsive Linear review shell

`src/components/arc/blocks/workspace-sidebar/workspace-sidebar.tsx` accepts optional `forceDesktopLayout` (default false). The review's containing shell owns automatic collapse at 880px and uses the existing hover/click peek at phone widths. `workspace-sidebar.module.css` exempts this opt-in desktop panel from the phone drawer width override. Default Arc sidebar consumers retain their existing phone drawer. The shell's automatic collapse does not overwrite its manually remembered width or collapsed state.

## 2026-10-08 toolbar follow-up composition

The opt-in Linear review reuses installed Arc FilterMenu/Popover, SegmentedControl, Select/ChipGroup, Avatar and the existing NewRequestProvider/Drawer. Summary count rows reuse the native Arc button style classes with normal pressed-button semantics; the summary switcher was first composed with Arc SegmentedControl and its existing motion, and now uses ChipGroup (below). The status strip radius is set through the existing `--segment-radius` hook. No Arc registry source or source hashes changed in this follow-up. Group creation links and the list-summary panel are gated by the preview presentation context. Exact source mappings, target-size tradeoff and verification are recorded in `linear-primitives-2026-10-13.md`.

### 2026-10-08 Projects folder preview

Nikhil confirmed that Projects remain as they are and become a collapsible tree folder. The optional `projectTree` extension on `src/components/arc/blocks/workspace-sidebar/workspace-sidebar.tsx` defaults to false and is supplied only by the Linear Requests Storybook fixture through `SidebarView.previewProjectTree`. The existing flat Project links, colours, context menus, navigation and creation stay intact. No nested Project data or new destinations are introduced.

The folder button, chevron rotation, 28px child inset, 1px branch guide and height-fold spring are adapted from the actual licensed `docs-sidebar` files returned by authenticated Arc MCP on 2026-10-08: `registry/blocks/docs-sidebar/docs-sidebar.tsx` and `registry/blocks/docs-sidebar/docs-sidebar.module.css`, source registry `https://uiarc.dev/r/pro/docs-sidebar.json`. Only this tree treatment is reused; the docs shell, sample content, version switcher, article reader and outline are excluded. `src/components/arc/blocks/workspace-sidebar/workspace-sidebar.module.css` retains Lane's existing row height, native link treatment and semantic hover/selection colours. Optional `--sidebar-icon-size` and `--sidebar-action-icon-size` hooks adjust SVG navigation/action glyphs only; default sizes, avatars and Project markers are preserved.

The branch remains mounted while its sourced Arc height spring folds it; `inert` and `aria-hidden` immediately remove closed links from focus and accessibility navigation. Arrow keys, Home and End navigate its existing links; Left returns focus to the folder before closing it. The current Project is indicated when folded, and selecting or creating a Project reveals the branch. New Project remains outside the fold. Both the spring and chevron respect reduced motion. `sidebar-project-tree.stories.tsx` exercises folding, focus order, keyboard navigation, native Project navigation/context menus and creation reveal. Browser verification is recorded by the parent refinement pass rather than inferred from source review.

### 2026-10-08 drawer motion and status chips

The current `RequestListSummary` composes installed Arc ChipGroup and Button. Its translate entrance (originally on the spring below; a tween since plan item 2.4) is extracted from authenticated Arc MCP `cart-drawer` source (`registry/blocks/cart-drawer/cart-drawer.tsx`, registry `https://uiarc.dev/r/pro/cart-drawer.json`): `physical(.42, 0)` with 104% → 0% translation and a reduced-motion fade. Only that motion reference is used. The cart products, image flight, quantities, checkout and modal semantics are excluded because Lane's summary is a nonmodal list region. Since plan item 2.4 the panel overlays the list's trailing edge instead of reserving width (a 350px spring on the list's width broke the transform-and-opacity rule for large surfaces); it enters on a 240 ms `ease.enter` tween and leaves on a 180 ms `ease.exit` tween, and below 760px of pane width the list hides behind it. The summary is gated by the existing Storybook presentation context.

The current preview's status selector and summary dimensions replace the earlier SegmentedControl composition with installed ChipGroup's documented single-select API. The Requests toolbar no longer uses SegmentedControl at all: its status views are the status pills (ChipGroup, with the “N more” DropdownMenu), and #274 removed the toolbar's SegmentedControl fallback. Workspace search still uses SegmentedControl. Toolbar SVGs are resized via their existing Lucide size prop; sidebar SVGs use the documented local hooks above. No icon source was fetched or installed from better-icons.

### 2026-10-08 saved Request code composition

The production Request row composes the installed official Arc Button (`variant="ghost"`, `size="sm"`, `loading`) for copying the saved workspace-local code. The Button source and documented API were read before reuse. Application code supplies a 44px target, semantic focus fill, in-place copied icon and announced feedback, visible retry after clipboard failure, and duplicate-write protection. No Arc source was changed, so its source hashes remain unchanged. The code comes from `requestNumber` through the shared formatter, independently of the opt-in Linear row-presentation context; illustrative preview identity remains a fallback only. Search adds the same saved code to its existing metadata. Existing UUID links and Request detail remain intact. New Storybook fixtures use explicit saved numbers to verify identity under sorting/filtering, keyboard copy, clipboard failure/retry, pending presses and long values. These fixtures do not insert workspace data.

The existing search highlight's fallback now uses Arc's normal foreground token on its accent-subtle background: the green accent-strong fallback measured 4.36:1 in browser checks. The explicit Linear search-highlight token remains available in its opt-in preview. No Arc palette or source file was changed.
