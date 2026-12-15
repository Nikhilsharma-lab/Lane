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
