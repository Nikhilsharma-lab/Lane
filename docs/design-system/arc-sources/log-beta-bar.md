# Change log: the beta bar

Part of [the Arc source ledger](../arc-sources.md), which lists every part.

### Dismiss is 32px again, with a 44px tap target on touch (2026-12-18)

Nikhil's answer on #679: the icon buttons go back to 32px.

- `src/components/arc/announcement-bar/announcement-bar.module.css` (local SHA-256
  `7196f70f3fc2da3724dd9762e91b3231402ce4e7ed46287107e04a4264748c65`): `--icon` reads `--control-height-lg` in place of
  `--space-8`. That's 32px with a mouse, upstream's size and what `--space-8` was until #634 made it 24px, and the theme's
  touch size, 36px, on touch. On touch each icon button's `::before` reaches `--touch-target` (44px; 0px with a mouse), as
  the list toolbar's icon buttons do, inside the bar's 6px padding. The bar is 45px with a mouse, as before, and 49px on
  touch; `--icon` is also the message's least height, so the server's bar is still as tall as the hydrated one.
  `e2e/beta-bar.spec.ts` measures Dismiss, its tap target and both heights.

### The bar is as tall before hydration as after (2026-12-18)

- `src/components/arc/announcement-bar/announcement-bar.module.css` (local SHA-256
  `29dbe3b091bfb258b017fb2900d3ba9129b56569f5b29df0cf708d8d51408404`): `.face:only-child` is `position: relative`.
  Upstream keeps every face out of the flow, so until the face reports its height the viewport is only its
  `min-height`, `--icon` (`--space-8`). Since #634 made `--space-8` 24px, the server's bar was 37px and the hydrated
  one 45px (the face is 32px), so everything under the bar, the Requests list's placeholder included, moved down 8px as
  the page hydrated (`e2e/list-remembers-place.spec.ts`). A face alone now sizes the viewport itself, at any width and
  however it wraps; while a rotation shows two, both overlap as upstream's do.

### Spec #631: the Announcement bar with Lane's beta note (#639, 2026-12-15)

Approved 2026-12-14 (#599, #606 item 7, `DESIGN.md` Approvals; the words on PR #642). The free `announcement-bar` is
installed with `pnpm dlx shadcn@latest add @uiarc/announcement-bar`, the command the Arc MCP gives. The CLI also
re-wrote `motion-tokens.ts` and `lib/motion-tokens.ts` from upstream; both were restored, so Lane's motion scale (#262)
is unchanged. The CLI drops the stylesheet's first comment line; it is put back, so the recorded upstream hashes are
the registry's own.

- `src/components/arc/announcement-bar/announcement-bar.module.css` (local SHA-256
  `d54e60d813e86631341510214692f245b66cead19bfd0e61af676edccbe115e7`): every literal reads a theme name, at the same
  geometry. Pixel lengths are `--space-*` steps (32px icon buttons are `--space-8`, the 6px / 8px / 16px padding is
  `--space-1` × 1.5, `--space-2` and `--space-4`); the bottom rule is `--border-width`; weights are `--weight-medium`
  and `--weight-normal`; the ring's 20px and the play glyph's 9px are `--icon-size-xl` and `--icon-size-xs` × .75; its
  stroke is `--lane-icon-stroke` at `--lane-opacity-faint` (.22, upstream's own value); the countdown's day gap is
  `--lane-character-width` × .8. The icon buttons' press and hover washes are `--interaction-pressed` and
  `--interaction-hover` in place of `currentColor` mixes. The inverted tone's muted text, a `color-mix` upstream, is
  `--background`: Lane uses only the neutral tone, and the theme file has no see-through background ink.
- `src/components/arc/announcement-bar/announcement-bar.tsx` (local SHA-256
  `b855c7e2d1d340bfe295b1278feea522b6ea1aa92d6e50f687ad1216a410d6f9`): `motion.*` components are `m.*`, as in every
  Arc component Lane renders under its strict `LazyMotion` boundary (#266). The three physical springs (stiffness and damping
  worked out from `spring.smooth`) are `spring.smooth` itself, and the countdown digits' spring is `spring.snappy`, so
  the motion contract holds (presets, bounce 0). The ring's remaining time is written
  `(interval - interval * progress.get()) / 1000`, the same value. Lucide's numeric `size` props are `data-icon-size`
  roles: `sm` for the action's arrow (14px), `md` for the arrows and Dismiss (16px), `xs` for play and pause (the
  stylesheet sizes those). Behaviour, props, keyboard and the `arc-announcement:<id>` dismissal key are upstream's.
- Lane's use (`src/components/shell/beta-bar.tsx`): one message, `tone="neutral"`, `dismissible`, `id="lane-beta"`,
  region label "Beta". With Bug reports on: "Lane is in beta and free while it is. Found something broken?" and the
  action "Report a bug", a button that opens #637's popup through `useReportBug()` (focus returns to it on close).
  With them off: "Lane is in beta and free while it is." and no action. `sidebar-view.tsx` mounts it first in `<main>`,
  above the content scroll area (`.betaBar`, `flex: none`), and first in the Settings branch's bare `main`, which
  becomes a 100dvh column (`.settingsMain`) so the Settings frame gives up the bar's height. It is hidden in print.
  `OfflineLine` keeps floating above it.

### Spec #631: the Request page in the Inbox layout (#635, 2026-12-15)

Approved 2026-12-14 (#598, `DESIGN.md` Approvals): Arc Pro's `inbox-triage` is a licensed derivation, not an install,
on the precedent of the search-results derivation (`adaptations-motion-shell-and-verification.md`). The full Pro
source, with `screen-shell`, was retrieved through the authenticated Arc MCP (`get_component inbox-triage`, registry
`https://uiarc.dev/r/pro/inbox-triage.json`) before adaptation. Original SHA-256s:

| File                                                       | SHA-256                                                            |
| ---------------------------------------------------------- | ------------------------------------------------------------------ |
| `registry/blocks/inbox-triage/inbox-triage.tsx`            | `cd77e0564a8622f8462fc0ebd3ea0f6dc213fd63789fa854bb97406e8181a123` |
| `registry/blocks/inbox-triage/inbox-triage.module.css`     | `82743d4e9e0a2464d0729387aa1bb089f70efaf9862da7723d93a67022706dac` |
| `registry/blocks/inbox-triage/inbox-triage-data.ts`        | `6481edbd35ca5445206e76b436ead9a2b98f791546413cbe6495e031d1797216` |
| `registry/components/screen-shell/screen-shell.tsx`        | `37562bada599f96c2bc908a82b098f3dbde4d012d7afc9d5dcc760417f5cec7e` |
| `registry/components/screen-shell/screen-shell.module.css` | `25f6568bee4e1c427cb67d87ba26791e43dfef096bb058d66a90189253baa782` |
| `lib/media.ts`                                             | `84c9244304b9e494d3904f73c07fb057268797ccacef3046933ae6d0e9b187e0` |

Nothing is installed or copied, so `arc-source-hashes.json` gains no entry, and nothing comes from
`prototype/598-request-page`. Lane's derived parts live in `src/components/requests/`, keep the source's structure and
use the installed Arc controls (`Button`, `Tooltip`, `DropdownMenu`, `Avatar`, `Badge`, `Alert`, Lane's adaptive popup):

- The open-item toolbar becomes the page's bar (`detail-strip.tsx`, on `PageStrip`): back, then the stepper's previous
  and next with their J/K tooltips and "N of M" after them, the trail, the tools, the one action
  (`detail-next-step.tsx`, Lane's lifecycle in place of Resolve, Assign and Snooze) and ScreenShell's panel toggle
  (`PanelRight`, `aria-pressed`, "Hide/Show details") at the end.
- The subject and its meta line become the column's title and state line (`detail-view.tsx`,
  `detail-properties.tsx`): Status and Priority in place of channel, priority and SLA, then "Conversation (n)", the
  Reader borrowing (#598).
- The customer panel becomes the side panel (`detail-side-panel.tsx`): the profile becomes the Requester's card
  (avatar, name, profile label; no email or copy button), the facts become Lane's `DetailProperties`, Billing, Tags and
  Linked issue are not taken, and Other conversations becomes Other Requests (code, title and status). Follow-up of and
  Follow-ups are Lane's.
- ScreenShell's right panel rule: docked from a 1080px window at its 320px default width, a sheet below. Lane's sheet
  is the adaptive popup (`detail-side-panel-popup.tsx`), not Arc's side sheet; the panel isn't resizable; the fold is
  kept in `localStorage` (`side-panel-fold.ts`) where ScreenShell keeps it in state. `ScreenShell` itself is not
  mounted: the frame stays `WorkspaceFrame` with `workspace-sidebar`.
- Not taken: the sample data, the Stripe and issue panels, snooze, resolve, channels, the availability switch, saved
  replies, the composer's Reply / Internal note switch and the shortcut dialog. The thread stays `DetailConversation`.
- CSS (`detail.module.css`) reads theme names only: the panel's 20px / 32px padding is `--space-6` / `--space-10`, its
  gaps `--space-3` and `--space-5`, its rows' 8px `--space-2`, the 320px width `--space-1` × 80.

### Spec #631: the Requests list in the Triage layout (#636, 2026-12-15)

Approved 2026-12-13 and 2026-12-14 (#597, spec #631's "The Requests list", `DESIGN.md` Approvals). The same licensed
derivation as #635: `get_component inbox-triage` was fetched again through the Arc MCP, and its six files match the
SHA-256s above, so the table stands. Nothing is installed or copied, `arc-source-hashes.json` gains no entry, and
nothing comes from `prototype/597-requests-list`. Lane's parts:

- **The row** (`request-row.tsx`, `layout="triage"`; `request-triage-row.module.css`) follows Inbox triage's list
  row: the face (the Requester's `Avatar` at `sm`, 28px), then the top line (name, then Lane's `LAN-n` where Arc has
  the company, then the age at the end in Lane's `LocalTime`), the subject (the title link), and the meta line (Lane's
  status and priority glyph menus, the Project, the "Follow-up of LAN-n" and "N follow-ups" pills, the blocked badge,
  concerns and the due tag in place of Arc's priority, channel and SLA, and the assignee at the end where Arc has the
  owner). Arc's last-message line is not taken. The name is `creatorName` (the row's "Submitted by"): the list read
  carries no taken-on name, so a Guest submission a Member took on still names the Guest. The row stays Lane's APG
  grid row (one tab stop, its name, `aria-level`, `aria-expanded`, the context menu); Arc's row button is not taken.
- **Its geometry**: Arc's 12px padding and face gap are `--space-3`, the 2px line gap `--space-1` / 2, the 6px name gap
  and meta margin `--space-2`, the 20px meta line `--space-6`, the 28px face `--space-1` × 7. The checkbox sits over
  the face with a mouse and shows on hover, while checked or while any row is checked (Arc's `.rowCheck` and
  `data-selecting`); on touch it keeps Lane's checkbox column. Unread and active colours are not taken: the previewed
  row keeps Lane's hover fill and its title goes to `--foreground`. Phone titles keep #240's two lines.
- **The page rules**: the list is one column of 312 to 360px beside the preview (288 to 320px on a page of 860px or
  less), as Arc's `.page` grid; at 680px and below the list stands alone (Arc shows one pane with a back button; Lane
  opens the Request page instead); at 440px the Project and the pills' words hide (Arc's `.rowCompany` and secondary
  labels). Arc measures `screen-main`, the page less a docked panel; Lane measures its list page with a
  ResizeObserver less the 320px panel when it docks (`list-panes.ts`). ScreenShell's 1080px panel rule is #635's.
- **The stepper** (`preview-stepper.tsx`) is the open item's previous, next and "3 of 36", at the start of the
  preview's bar where the preview had Close, with Lane's J and K tips. It counts the list's drawn Requests once.
- **Not taken**: Arc's segmented filter (All, Unread, Due soon), sort menu, search, bulk bar, snooze and resolve
  moves, row exit and enter motion, scroll fades, hidden scrollbars and the shortcut dialog. The list keeps its own
  toolbar, status views, selection tray and motion. The preview fold (Space, the toolbar's `Columns2` button) and its
  memory are Lane's (spec #631); Arc's page has no fold.
- **The preview's column** loses the no-gap and no-rule overrides left from its tabs (`detail.module.css`): it reads
  as the page's column at a narrower width.
