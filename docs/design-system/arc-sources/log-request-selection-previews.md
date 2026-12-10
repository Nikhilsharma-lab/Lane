# Change log: Request selection and Geist previews

Part of [the Arc source ledger](../arc-sources.md), which lists every part.

## 2026-10-08 density and navigation correction

Request rows use a local 44px minimum (`calc(var(--space-10) + var(--space-1))`), replacing `--space-16` (64px). Outer vertical padding is zero on a single-line desktop row, or `--space-1` (4px) when stacked; title padding is `--space-1` (4px) per side. Long titles still grow, metadata wraps at narrow widths, and touch property targets remain 44px. The shared 12px hover radius remains. This is a local Requests composition change, not a global spacing-token change.

## 2026-10-08 Request selection

Official `checkbox` and `floating-button-group` registry files were fetched from their recorded `https://uiarc.dev/r/<id>.json` URLs after the shadcn installer encountered an unavailable transitive Radix release. Checkbox uses pinned `@radix-ui/react-checkbox@1.3.11`, compatible with the installed Radix primitive/slot versions. Existing registry dependencies were preserved.

- `src/components/arc/floating-button-group/floating-button-group.tsx`: an optional non-interactive `leading` slot supplies the selected count; upstream arrow-key navigation and shared highlight remain intact.
- `src/components/arc/floating-button-group/floating-button-group.module.css`: a 44px minimum target for phone/coarse pointers. The floating shadow resolves to the user-requested `none` foundation token. 2026-10-22 (#91): the `:root[data-theme="dark"] .group` block was deleted; it reassigned the `--fbg-*` hooks to the same tokens as light.
- Lane composition: left-side row checkboxes, 12px selected/hover surfaces, and a sticky bottom selection toolbar in the main pane. Selection is limited to expanded rows on the current page and clears on view changes. Open-only selections can use the existing guarded Pick up action; In Progress-only selections can use the existing guarded Done action. Mixed selections and guests can copy links. No new lifecycle permission or transition is introduced. Each mutation retains session-derived identity and its existing workspace/status guard. Partial failures remain selected; pending operations block duplicate invocation and stop starting further work after navigation.
- Stored picker photos use the official Arc Avatar with initials on missing/failed images. Unassigned Requests use a neutral circular person glyph, with no presence/activity claims.

Linear's live accessibility tree confirmed the selected count, contextual action, commands and clear controls after keyboard row selection. Chrome returned blank screenshots and interrupted the command-menu click, so exact visual/menu parity is not claimed.

### 2026-10-08 selected-row polish

- `src/components/arc/checkbox/checkbox.module.css`: keyboard focus changes the drawn square to foreground/surface tokens; the 44px click area stays transparent, with no grey tile, outline or shadow. Pointer selection retains upstream Rose control-on/control-glyph colours.
- `src/components/arc/user-menu/user-menu.module.css`: the trigger name uses the body line-height so its ellipsis container does not clip descenders.
- Application composition joins adjacent selected rows within each group with square connecting edges and 12px outer corners. Unselected gaps and group boundaries end each selected block. Picker photos, initials and the neutral unassigned circle use 22px visible dimensions to match Arc small badges; existing 32px desktop and 44px touch targets stay available.
- Rechecked the official theming guide: the existing native Rose light/dark accent and control presets already match Arc and remain unchanged. Selected surfaces use accent-subtle; text uses foreground; checkboxes use the separate control tokens.

2026-10-08 Green accent: both application and Storybook root attributes now select the native Green preset. `src/components/arc/badge/badge.module.css` uses foreground text for info badges, following the existing warning-badge contrast adaptation. Green accent-strong text measured 4.03:1 on a selected/focused Request row in light mode; the icon, border and tint retain native accent tokens. The foundation palette is unmodified.

### 2026-10-08 isolated Geist colour preview

Nikhil approved a neutral-and-blue Geist colour preview for Requests and the sidebar. The preview adapter is enabled only by `data-color-system="geist"` on dedicated Storybook roots. Arc components, APIs, geometry, typography and motion remain the implementation foundation. The production document root keeps its existing palette.

- `src/components/arc/button/button.module.css`: optional neutral hover/pressed colour and opacity roles replace alpha feedback in the Geist preview; added keyboard fills are explicitly limited to that preview root. Arc colour fallbacks and production focus behaviour remain intact.
- `src/components/arc/badge/badge.module.css` and `src/components/arc/alert/alert.module.css`: optional `--state-{neutral,info,success,warning,danger}-*` roles allow solid text, surface, border and hover values rather than mixing a semantic colour over an unknown row background. The original Arc expressions are exact fallbacks.
- `src/components/arc/blocks/workspace-sidebar/workspace-sidebar.module.css`, `src/components/arc/user-menu/user-menu.module.css`, `src/components/arc/filter-toolbar/filter-toolbar.module.css`, `src/components/arc/floating-button-group/floating-button-group.module.css`, `src/components/arc/dropdown-menu/dropdown-menu.module.css`, `src/components/arc/context-menu/context-menu.module.css` and `src/components/arc/select/select.module.css`: optional semantic interaction roles supply explicit neutral hover/pressed/focus fills. Sidebar drawer surfaces can consume the navigation background. Selection trays can consume the selected surface. Existing formulae remain fallbacks, with no change to sizing, radii, layout, animation, portals or behavior.
- Checkbox required no source change: its existing control-on, glyph and focus tokens already support the adapter, and its surrounding hit area remains transparent.

Only `localSha256` is updated for adapted CSS. Recorded registry URLs and upstream hashes are preserved. Preview rendering and interaction verification remain separate from this source-identity record.

### 2026-10-08 shared Geist selection state

The opt-in Geist Requests preview now uses the same selection surface for persistent selected states, including hover and press. These roles are absent from production roots, so the Arc expressions remain their exact fallbacks. New selectors that did not exist in Arc are limited to `:root[data-color-system="geist"]`.

- `src/components/arc/blocks/workspace-sidebar/workspace-sidebar.module.css`: current navigation highlight and the active global-search control consume selection text/icon/fill roles. Ordinary navigation hover remains neutral.
- `src/components/arc/segmented-control/segmented-control.module.css`: selected option mark and label use the same selection fill/text/border roles without changing its shared-layout motion.
- `src/components/arc/select/select.module.css`: Radix checked options retain a selection fill independently of the transient highlighted option.
- `src/components/arc/filter-toolbar/filter-toolbar.module.css`: checked filter-radio rows and applied-filter chips consume selection roles; unselected pointer/keyboard highlights remain neutral.
- `src/components/arc/user-menu/user-menu.module.css`: current workspace, current destination and selected theme segment use persistent selection roles while regular account commands retain their neutral focus highlight.
- `src/components/arc/floating-button-group/floating-button-group.module.css`: pressed toggle actions keep the selection fill under their moving highlight. `data-active` alone remains transient and neutral.
- `src/components/arc/chip-group/chip-group.module.css`: selected property chips consume shared selection text/icon/border/fill roles in normal, hover and pressed states. Checkmark, layout and sizing remain unchanged.
- `src/components/arc/pagination/pagination.module.css`: the current page uses the same selected surface before and after the moving mark is measured.
- Application-only `src/components/requests/request-property-pickers.module.css` and `src/components/requests/tasks/data-table-toolbar.module.css` apply those roles to the chosen Project and active title filter. No extra selection semantics or actions are introduced.

Regular dropdown/context menus contain commands, not persistent choices, so they remain neutral on hover/focus. Unselected status badges retain status colours; selected Request metadata shares its row colour pair with a 1px `--selection-property-border` (Blue 700 light / Blue 600 dark). Focused/open metadata keeps a Blue 900 border cue. Checkbox squares retain the separate solid control-on/glyph roles for checkmark contrast; their hit areas stay transparent. The adapter owns exact Geist values; no new component-local palette was added.

The shared-selection preview also preserves visible keyboard position: selected tab/chip/option/navigation/workspace/page labels underline only for `:focus-visible`. Selected icon-only controls draw a short, absolutely positioned underline beneath the icon. All cues are scoped to the Geist preview root; no outline, shadow, border width or layout size changes. This updates the above selection CSS modules and `src/components/arc/button/button.module.css` for Project-option label focus. The browser specimen checks keyboard cues alongside the exact theme-specific selection pair.

The selection rule remains Blue 300 background / Blue 900 content in both native theme ramps. `src/components/arc/filter-toolbar/filter-toolbar.module.css` keeps applied-filter remove icons on the same selected surface during hover/focus/press. `src/components/arc/user-menu/user-menu.module.css` renders selected shortcut text at full opacity. `src/components/arc/blocks/workspace-sidebar/workspace-sidebar.module.css` keeps selected search/unread labels, unread indicators and Project dots in the selected foreground through the existing six Project-tone tokens. These Arc refinements remain Geist-root-scoped with exact fallbacks. The latest application-only follow-up replaces a 1.026:1 Gray 400 selected-property stroke and narrows unselected row focus to `:has(.title:focus-visible, .propertyTrigger:focus-visible)`, keeping checkbox focus on its square. Two browser regressions reproduced the defects; 12/12 focused browser stories now pass at 1440px light and 390px dark. TypeScript, lint, Arc source verification (63 files/25 adaptations) and diff checks also pass locally. No Arc source or hash changes were required for this follow-up.

- `src/components/arc/context-menu/context-menu.tsx` (#564): a target whose role takes no expanded state (a Requests grid row) keeps its own `aria-expanded` instead of losing it to the trigger props. An Original Request row says whether its follow-ups show; rows without one leave it out, as before.
