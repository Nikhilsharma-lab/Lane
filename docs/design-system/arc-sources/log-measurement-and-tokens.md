# Change log: measurement dates and token enforcement

Part of [the Arc source ledger](../arc-sources.md), which lists every part.

### 2026-10-16 Custom measurement dates

The free official [Arc Calendar](https://uiarc.dev/components/calendar) was read through Arc MCP and installed verbatim from `https://uiarc.dev/r/calendar.json`. Its `calendar.tsx`, `calendar.module.css` and previously absent shared `lib/use-today.ts` are recorded with upstream SHA-256 values in `arc-source-hashes.json`. Existing Arc foundation, motion helpers and adaptations were preserved. The registry's Motion and Lucide dependencies were already installed; no dependency was added. These three files have no Lane source adaptations.

`src/components/requests/measurement-date-dialog.tsx` composes that Calendar with the installed Arc Dialog, Input and Button. From and To inputs share a single calendar; selecting From moves to To. Lane stages edits until Apply dates, validates real local calendar dates and their order, restores the Measurement window trigger after dismissal, and isolates portalled keyboard events from the Request composer. Cancel and Escape preserve the previously saved range. Application CSS uses existing token values, including the accent token for calendar icons. This is an application composition, not a new date-picker primitive.

`src/components/arc/dialog/dialog.tsx` adds an optional `overlayClassName` composition hook to both its Motion and bare-Radix paths. The nested date dialog uses that hook to place its overlay/content at layers 52/53, above the parent composer's unchanged Arc layers 50/51, so its overlay dims the composer too. No layer tokens currently exist in Lane; these scoped integers control stacking only. Default Dialog styling, motion, positioning and semantics remain unchanged.

`src/components/arc/dialog/dialog.module.css` uses `overflow: clip` only on `layout="composer"` content. The form's existing inner body remains the scroll container. Unlike `hidden`, `clip` prevents focus changes from scrolling the entire composer and hiding its header, while retaining the rounded clipping boundary. Default Dialog overflow is unchanged.

### 2026-10-16 Property menu icons and trailing selection mark

Official Arc Select and DropdownMenu APIs were checked through MCP. `src/components/arc/select/select.tsx` adds an optional `icon?: ReactNode` to options, rendered outside ItemText so accessible labels and native values remain plain text. `src/components/arc/select/select.module.css` sizes the slot with existing tokens and keeps the keyboard underline on the text. Priority options reuse Lane's existing PriorityGlyph and semantic colours.

`src/components/arc/dropdown-menu/dropdown-menu.tsx` adds an optional `trailingIcon?: ReactNode` item slot; `src/components/arc/dropdown-menu/dropdown-menu.module.css` aligns it at the inline end. Measurement-window selection now uses that slot for its checkmark, with CalendarDays as the leading icon. Existing consumers retain their default rendering, keyboard behavior and motion. The default measurement pill reads Measurement dates; the existing 30-day default remains selected in its menu.

### 2026-10-16 Custom measurement date range

The custom measurement menu now opens the official [Arc Date Range Picker](https://uiarc.dev/components/date-range-picker), discovered through Arc MCP and installed from `https://uiarc.dev/r/date-range-picker.json`. It replaces the separate From/To inputs and single-date calendar composition above. Existing shared motion tokens and `lib/use-today.ts` were not overwritten, and no dependency was added.

`src/components/arc/date-range-picker/date-range-picker.tsx` adds optional `embedded` and `onCancel` props for composition inside Lane's existing Arc Dialog. The default trigger-to-panel presentation remains unchanged. Embedded mode omits only that trigger/surface, delegates dismissal and opening motion to the containing Dialog, initializes its draft/layout/focus through the stock opening path, and leaves scrolling to the modal. The preset rail is omitted when `presets` is empty, with its responsive threshold accounting for the absent rail. `src/components/arc/date-range-picker/date-range-picker.module.css` adds normal-flow panel positioning in embedded mode. Native range stretching, endpoint glides, rolling labels, month navigation, hover preview, keyboard operation and reduced-motion behavior are retained.

The application keeps nested layers 52/53 and the existing menu-to-dialog focus handoff. Dates are parsed and saved as local calendar days. Only Apply commits both endpoints; Cancel, Escape and outside dismissal preserve the saved range and return focus to Measurement window. Arc orders reverse selections and permits same-day ranges. The modal uses two months when space permits and one on narrow screens; no request numbers or measurement values are cleared by date selection.

### 2026-10-16 Supabase shared controls (Tasks 1–2)

`src/components/arc/button/button.module.css` adds optional size-specific radius/padding and material hooks, including primary/danger raised shadows and a default raised surface for Lane's secondary variant. Arc's secondary maps to Supabase's default, not its differently styled secondary. Hover/focus/pressed fills keep their semantic variants. `src/components/arc/input/input.module.css` adds field, border, read-only and invalid-state tokens, preserving plain composer fields. `src/components/arc/badge/badge.module.css` exposes default padding, minimum height and icon gap. All hooks retain Arc fallbacks; React APIs and motion are unchanged. Supabase source is pinned to `64a6aa908594975646d157def9e7a74940634d8f`. Geist, sentence case, existing font sizes/line heights and motion remain deliberate differences. See `supabase-controls-verification-2026-10-16.json` (historical).

The icon-pill follow-up adds a CSS `:has(.icon)` leading-inset hook in `src/components/arc/badge/badge.module.css`. Lane supplies 8px for default and 4px for compact icon badges; trailing padding stays 12px/8px. Text-only pills are unchanged, and plain Arc keeps its previous padding through fallbacks.

### 2026-10-16 Supabase application adoption

The dropdown-menu, context-menu and select CSS modules expose optional menu padding, item radius and padding hooks. The root dropdown/select use shadow-md; context menus retain shadow-lg. Popover exposes padding and shadow hooks. Dialog exposes background and shadow hooks, mapped to Studio's actual `bg-dash-sidebar` and light shadow-md/dark shadow-xs. Textarea, PasswordField and SearchField share the approved Input field and border hooks; Textarea uses px-3/py-2. Original Arc values remain as fallbacks. React APIs, handlers, focus management, motion and composer layouts are unchanged. Select retains Arc's trailing check placement, so its px-2/pl-8 reference insets are mirrored. Lane retains Arc typography and its resulting row height; these are styling adaptations rather than identical copies of Supabase components.

Sources at `64a6aa908594975646d157def9e7a74940634d8f`: `packages/ui/src/components/shadcn/ui/{dropdown-menu,select,dialog,popover,textarea}.tsx`. Clerk uses its existing appearance variable API to share primary action, field and focus colours. The app and Storybook already load this theme globally; no separate activation flag or new component API is introduced.

Adapted field files: `src/components/arc/textarea/textarea.module.css`, `src/components/arc/password-field/password-field.module.css`, `src/components/arc/search-field/search-field.module.css`. Each keeps the original field behavior and reads the shared optional material hooks described above.

### 2026-10-16 Global token enforcement (explicitly authorised)

The shared `src/components/arc/button/button.module.css` supplies its inherited icon role through `--button-icon-sm/md/lg`, mapped to existing Supabase icon tokens (14/18/20px). Unsized send and loading icons no longer inherit Lucide's 24px default. Arc label transitions and press motion are unchanged.

Replaces remaining fixed CSS consumer dimensions, radii, typography and local materials with theme roles. Spacing calculations preserve Lane composition proportions; corner sizes use the shared radius scale. CSS durations retain their relative timing through the shared duration token; JavaScript spring physics and SVG drawing geometry remain Arc behavior. Literal fallbacks no longer bypass the theme. The foundation retains reference defaults for new geometry roles, and the production mapping resolves them to Supabase. Date-range morph radii are measured from CSS and retarget when the document theme changes; compact cells use CSS spacing expressions instead of a fixed inline cell size.

Updated licensed files:

- `src/components/arc/alert/alert.module.css`
- `src/components/arc/avatar/avatar.module.css`
- `src/components/arc/badge/badge.module.css`
- `src/components/arc/blocks/workspace-sidebar/workspace-sidebar.module.css`
- `src/components/arc/button/button.module.css`
- `src/components/arc/checkbox/checkbox.module.css`
- `src/components/arc/chip-group/chip-group.module.css`
- `src/components/arc/context-menu/context-menu.module.css`
- `src/components/arc/date-range-picker/date-range-picker.module.css`
- `src/components/arc/date-range-picker/date-range-picker.tsx`
- `src/components/arc/dialog/dialog.module.css`
- `src/components/arc/drawer/drawer.module.css`
- `src/components/arc/dropdown-menu/dropdown-menu.module.css`
- `src/components/arc/empty-state/empty-state.module.css`
- `src/components/arc/filter-toolbar/filter-toolbar.module.css`
- `src/components/arc/floating-button-group/floating-button-group.module.css`
- `src/components/arc/foundation.css`
- `src/components/arc/input/input.module.css`
- `src/components/arc/notification-center/notification-center.module.css`
- `src/components/arc/pagination/pagination.module.css`
- `src/components/arc/password-field/password-field.module.css`
- `src/components/arc/popover/popover.module.css`
- `src/components/arc/progress/progress.module.css`
- `src/components/arc/radio-group/radio-group.module.css`
- `src/components/arc/search-field/search-field.module.css`
- `src/components/arc/segmented-control/segmented-control.module.css`
- `src/components/arc/select/select.module.css`
- `src/components/arc/skeleton/skeleton.module.css`
- `src/components/arc/textarea/textarea.module.css`
- `src/components/arc/toast-stack/toast-stack.module.css`
- `src/components/arc/tooltip/tooltip.module.css`
- `src/components/arc/user-menu/user-menu.module.css`

The rail width expression in `src/components/arc/blocks/workspace-sidebar/workspace-sidebar.tsx` now reads `--space-16` instead of a fixed 64px, retaining the original morph calculation.

2026-10-16 toolbar consistency: `src/components/arc/filter-toolbar/filter-toolbar.module.css` uses `--radius-control` for the popover trigger, matching sibling toolbar buttons. Filter chips and the separate morph presentation retain their existing shapes.

### 2026-10-16 App-wide icon token audit

Lucide and marked custom icons share the foundation size rule; role attributes select source-backed sizes. Component icon slots use matching roles, including nested Button icons, Badge and EmptyState defaults. Numeric JSX dimensions are removed; SVG drawing coordinates and motion are unchanged. The production token checker now audits icon props and sizing utilities as well as CSS.

Adapted files:

- `src/components/arc/alert/alert.tsx`
- `src/components/arc/blocks/workspace-sidebar/workspace-sidebar.tsx`
- `src/components/arc/checkbox/checkbox.tsx`
- `src/components/arc/chip-group/chip-group.tsx`
- `src/components/arc/context-menu/context-menu.tsx`
- `src/components/arc/date-range-picker/date-range-picker.tsx`
- `src/components/arc/dialog/dialog.tsx`
- `src/components/arc/drawer/drawer.tsx`
- `src/components/arc/dropdown-menu/dropdown-menu.tsx`
- `src/components/arc/empty-state/empty-state.tsx`
- `src/components/arc/filter-toolbar/filter-toolbar.tsx`
- `src/components/arc/pagination/pagination.tsx`
- `src/components/arc/password-field/password-field.tsx`
- `src/components/arc/progress/progress.tsx`
- `src/components/arc/search-field/search-field.tsx`
- `src/components/arc/select/select.tsx`
- `src/components/arc/toast-stack/toast-stack.tsx`
- `src/components/arc/user-menu/user-menu.tsx`
- `src/components/arc/alert/alert.module.css`
- `src/components/arc/badge/badge.module.css`
- `src/components/arc/blocks/workspace-sidebar/workspace-sidebar.module.css`
- `src/components/arc/button/button.module.css`
- `src/components/arc/checkbox/checkbox.module.css`
- `src/components/arc/chip-group/chip-group.module.css`
- `src/components/arc/context-menu/context-menu.module.css`
- `src/components/arc/dropdown-menu/dropdown-menu.module.css`
- `src/components/arc/empty-state/empty-state.module.css`
- `src/components/arc/filter-toolbar/filter-toolbar.module.css`
- `src/components/arc/floating-button-group/floating-button-group.module.css`
- `src/components/arc/select/select.module.css`
- `src/components/arc/toast-stack/toast-stack.module.css`
- `src/components/arc/user-menu/user-menu.module.css`
- `src/components/arc/foundation.css`

2026-10-16 compact section action: `src/components/arc/button/button.module.css` adds reusable `iconCircle` sizing using shared spacing and full-radius tokens. The Requests section Add link composes this with the shared button/ghost classes; its page-specific hover paint was removed. Its tooltip uses the existing plain presentation.

2026-10-16 shared tooltip correction: `src/components/arc/tooltip/tooltip.module.css` uses raised surface/foreground instead of an inverted white plate, with text-xs and 6px/8px token-derived padding. Text measurement widths use the same horizontal inset. This applies to every Arc tooltip in Lane.
