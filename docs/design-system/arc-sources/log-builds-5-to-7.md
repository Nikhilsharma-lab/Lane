# Change log: Builds 5–7

Part of [the Arc source ledger](../arc-sources.md), which lists every part.

### Build 5.3: rows, status pills and toolbar menus (#274, 2026-11-08)

- `src/components/arc/blocks/workspace-sidebar/workspace-sidebar.module.css`: the active Project row no longer points the six Project-tone tokens at the selection icon colour, so its dot keeps its own colour (A25). The row's selected fill, text and unread dot are unchanged. This replaces the earlier note that selected Project dots take the selected foreground.
- `src/components/arc/filter-toolbar/filter-toolbar.module.css`: the `presentation="popover"` panel sizes to its content, never narrower than Arc's 64-step width and never wider than the viewport less its margin, so "Waiting to be taken on" and its count fit (A227). The morph presentation is unchanged.
- The status pills' "N more" overflow stays Arc `dropdown-menu`, now with each view's glyph as the item icon (Arc's standard icon inset) and Arc's `trailingIcon` check on the current view (A29). Arc source is unchanged.
- The Request row menu passes icons for Select, Open Request, Preview and the Copy items, so Arc `context-menu` never falls back to its "···" glyph there (A28). Arc source is unchanged.

### Build 6.1: the release date picker (#277, 2026-11-09)

The Journey's release form and "Is it live?" pick the release date with the official free [Arc Date Picker](https://uiarc.dev/components/date-picker), read through Arc MCP and installed with the shadcn CLI from `https://uiarc.dev/r/date-picker.json` (ticket #277 and spec #256 name the install). It brings back the official [Arc Calendar](https://uiarc.dev/components/calendar) from `https://uiarc.dev/r/calendar.json`, deleted on 2026-10-21 while nothing used it. The installer's offers to overwrite `motion-tokens.ts`, `lib/motion-tokens.ts` and `lib/use-today.ts` were declined, so Lane's motion scale and the unchanged `use-today.ts` stay as they are; Motion and Lucide were already installed and no dependency was added. Upstream hashes were taken from the files as written, before adapting them. Both load only inside the Journey popups' and "Is it live?" release step's code, never in a page's first load.

The adaptation is the one `date-range-picker` had, with each component's API, behaviour, keyboard operation and reduced-motion branches unchanged:

- `src/components/arc/date-picker/date-picker.tsx` and `src/components/arc/calendar/calendar.tsx`: `motion.*` becomes `m.*` (Build 3, `LazyMotion`); the 0.14s exits use `motionTokens.duration.exit`; the calendar's month-strip spring (`visualDuration: 0.36`) uses the no-bounce `spring.smooth`; numeric Lucide sizes become `data-icon-size="md"`.
- `src/components/arc/date-picker/date-picker.module.css` and `src/components/arc/calendar/calendar.module.css`: pixel gaps, paddings and sizes become the theme's `--space-*` steps (or `calc` multiples of `--space-1`), `1px` borders `--border-width`, weights `--weight-medium`/`--weight-normal`, opacities the nearest `--lane-opacity-*` step, `100ms` the instant duration and the popover's `z-index: 20` `--lane-layer-popover`.

Lane, not Arc, handles Escape inside a popup: Radix hears Escape on the document before the picker's own handler, so the release form (`src/components/requests/picker-escape.ts`) hears it first on the window and, with the calendar open, closes only the calendar through the picker's own button.

### Build 6.5: the Request pane and its properties, finished (#281, 2026-11-13)

- `src/components/arc/comment-thread/comment-thread.tsx`: an optional `renderText(text)` draws a comment body's plain text between @mentions, so Lane's `DetailConversation` shows web addresses as links that open in a new tab (`src/components/linked-text.tsx`, the Quarter notes' rule from `src/lib/text-links.ts`). Mentions keep their highlight; without the prop a body shows as before. Comments never fold. No other API, motion or styling changes.
- `src/components/arc/dropdown-menu/dropdown-menu.tsx` and `src/components/arc/select/select.tsx` (B37): the menu content takes Lane's `inertBehind` (`src/lib/inert-behind.ts`) as its ref. Radix already hides what's behind an open DropdownMenu or Select from screen readers; `inertBehind` makes the same elements `inert`, so the sidebar, the skip link and the page can't take focus either (axe "aria-hidden-focus"). Like Radix's `aria-hidden`, it spares the ancestors of live regions and scripts, and it lifts as soon as the menu starts closing so focus can return during the exit. One shared helper, so any Radix layer can take it the same way. No API, motion or styling changes.
- `src/components/arc/toast-stack/toast-stack.tsx` and `src/components/arc/toast-stack/toast-stack.module.css` (B34): an optional `field: { label, value }` on a toast shows a read-only Arc-styled field under the copy, which selects its whole text on focus; a press in it neither swipes the toast nor opens the stack. Lane's "Couldn’t copy" message uses it to hold the link (or code) the clipboard refused, and stays until it's closed. Without `field` a toast is unchanged.

### Build 6 review fixes (#256, 2026-11-14)

- `src/components/arc/toast-stack/toast-stack.tsx`: the stack's `section` carries `data-toast-stack`, a stable hook for Lane's two app-wide rules in `src/app/globals.css` (the messages step aside while "Is it live?" is open, C2-12, and move to the top on a phone while a popup is open, B30), which had found the stack by its accessible name. Markup, behaviour, motion and the public API are otherwise unchanged; the installed upstream hash is retained.

### Build 7.2: Impact's tabs (#283, 2026-11-13)

Impact's My work and Outcome report tabs are the official free [Arc Tabs](https://uiarc.dev/components/tabs), read through Arc MCP and installed with the shadcn CLI from `https://uiarc.dev/r/tabs.json` (ticket #283 and spec #256 name it). The installer's offers to overwrite `motion-tokens.ts` and `lib/motion-tokens.ts` were declined, so the selection pill's `spring.morph` and the panels' `spring.smooth` are Lane's no-bounce scale (Build 2). The tab is controlled by the page address (`src/components/impact/impact-screen-live.tsx`). The adaptation, with the API, keyboard operation (arrows, Home, End), inert outgoing panel and reduced-motion branches unchanged:

- `src/components/arc/tabs/tabs.tsx`: `motion.*` becomes `m.*` (Build 3, `LazyMotion`); the scroll buttons' numeric Lucide sizes become `data-icon-size="md"`.
- `src/components/arc/tabs/tabs.module.css`: `1px` borders become `--border-width`; the 35px edge fades `calc(var(--space-1) * 9)`; the 33px scroll buttons `calc(var(--space-1) * 8)`; the 5.5rem trigger minimum `calc(var(--space-1) * 22)`; the trigger corner `calc(var(--radius-control) - var(--radius-sm))`; weight 500 `--weight-medium`; opacity .5 `--lane-opacity-disabled`; the ±3px focus offsets `calc(var(--space-1) * ±0.75)`; z-index -1 `--lane-layer-underlay`, and the scroll buttons' 2 and the labels' 1 `--lane-layer-raised` (the labels only need to sit above the -1 selection).
- `package.json` pins `@radix-ui/react-tabs` to `1.1.21`, as `react-checkbox@1.3.11` is pinned above. Tabs 1.2.1 brought its own newer copies of Radix's shared parts (presence, roving focus, primitive); 1.1.21 uses the copies Dialog, Select and Menu already ship, which keeps Impact within its page budget and takes about 5 KB off Request detail's first load. A newer tabs needs the other Radix packages moved with it.

### Build 7.4: the New Request composer (#285, 2026-11-14)

The composer's Goal / No measurable impact choice is the official free [Arc Radio cards](https://uiarc.dev/components/radio-cards), read through Arc MCP and installed with the shadcn CLI from `https://uiarc.dev/r/radio-cards.json` (ticket #285 and spec #242 name it). The installer's offers to overwrite `motion-tokens.ts` and `lib/motion-tokens.ts` were declined, so Lane's motion scale stays. Each card says what its choice means, so the card that isn't chosen still reads as a choice (C20). API, keyboard operation and reduced-motion branches are unchanged:

- `src/components/arc/radio-cards/radio-cards.tsx`: `motion.*` becomes `m.*` (Build 3, `LazyMotion`); the ring's hand-built stiffness/damping glide becomes the no-bounce `motionTokens.spring.morph` it was derived from.
- `src/components/arc/radio-cards/radio-cards.module.css`: pixel gaps, paddings and sizes become `--space-*` steps (or `calc` multiples of `--space-1`), `1px` and `1.5px` borders `--border-width` (×1.5), the 20px corners `--radius-surface`, the 18px glyph slot `--icon-size-md`, weight 500 `--weight-medium`, the ring's layer `--lane-layer-raised`, and the checked card's colour mix the theme's `--control-on-subtle`.

Two adaptations of installed sources:

- `src/components/arc/date-range-picker/date-range-picker.tsx`: it never opens on a month before `minDate`'s (with two months shown it opened on last month, C2), and an optional `formatRange(range)` writes the summary, the trigger and the spoken start in the app's own date format; the measurement dialog passes Lane's `plannedDay`, so the calendar, the chip and the review step read alike (C9). Without `formatRange` it formats as before.
- `src/components/arc/dropdown-menu/dropdown-menu.tsx`: a menu with a checked `menuitemradio` puts focus on it once it opens, as Arc `select` does (C13). The Measurement window menu marks its choice that way; menus without a checked choice open as before.

### Build 7 review fixes (2026-11-15)

- `src/components/arc/empty-state/empty-state.tsx` and `empty-state.module.css`: `description` is optional. Without one the state is its title alone: the description's line is not shown (`.root p:has(> .line:only-child:empty)`), and while a leaving description fades out its line stays, so the copy still morphs in place. Impact's empty My work ("Requests you file or pick up show here.", #283) and the list's one-sentence status lines (#240 decision 8) use it, where they had hidden Arc's `<p>` with their own CSS.
