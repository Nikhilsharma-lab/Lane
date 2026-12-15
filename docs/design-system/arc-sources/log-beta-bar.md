# Change log: the beta bar

Part of [the Arc source ledger](../arc-sources.md), which lists every part.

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
