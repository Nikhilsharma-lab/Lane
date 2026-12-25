# December 23: rows, popups and the Conversation link take a finger; single-choice menus read as radios (#700), built; its PR is open

Issue [#700](https://github.com/Nikhilsharma-lab/Lane/issues/700), the fourth of the seven bug PRs from #685. Branch
`fix/700-touch-targets-and-radios` (on `decb9bda`), in an agent worktree. Notes, the run script, walk logs and
before/after screenshots: `~/Documents/Work/lane-build-notes/700/`.

- **Built:**
  - **L5:** the row's and the group header's hover fills sit in `@media (hover: hover)`, so a tapped row isn't left
    grey on a phone.
  - **L6:** on touch the row's checkbox, status and priority glyphs and assignee keep their size and take a 44px tap
    through an invisible extension (`--touch-target`, #631's pattern). Nikhil's call on #700: where two controls sat
    closer than that, touch opens the gap so no extension reaches another control. On the Triage row the glyphs sit
    28px apart and the meta line sits 2px lower; on the line row the glyphs clear the title link and the assignee
    clears its neighbours. The meta line's clip box reaches past the line by the extensions (padding that negative
    margins cancel), in place of the `overflow-clip-margin` first proposed: Safari has none, and Chromium takes no
    `calc()` in it. With a mouse nothing moves.
  - **P4:** the centred dialog's Close (640px and wider) takes the touch tap through a Lane class on the desktop
    `ArcDialogContent` (`adaptive-dialog.tsx`, `popup.module.css`). The phone sheet's Close was already 44px; the
    issue's selector change was dropped (Nikhil's call on #700).
  - **R6:** "Conversation (n)" takes the touch tap.
  - **L10:** Arc `context-menu`'s `checked` items are `menuitemradio`, as `dropdown-menu` does; no Lane menu is
    multi-choice. Ledger: `arc-source-hashes.json`, `arc-sources/log-touch-targets.md`.
- **Checked locally:** typecheck, lint, biome, `design:check`, the full unit suite, `bundle:check`, the CI e2e set with
  the new `e2e/touch-targets.spec.ts` (now in it; red on `main`'s code), and the four specs whose `menuitemcheckbox`
  became `menuitemradio` (except `perf-mark-done`, which needs a perf target). Walked as Admin, Member and Viewer,
  light and dark, 390 / 768 / 1024 / 1440 on touch and 1440 with a mouse, reduced motion; the popups (Keyboard
  shortcuts, New Request, Edit Request, the side panel's, Report a bug, Invite people) at 1024 on touch; the row
  menu's Priority radios by keyboard.
- **Not done:** Copperline (the walk used the e2e helpers' rows), a physical phone or any WebKit run (only Chromium is
  installed), and the Lane Staging check after merge.
- **Next:** review and merge the PR, check on Lane Staging after merge, then the next bug PR from #685.
