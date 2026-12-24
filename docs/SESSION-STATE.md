# Shared Claude / Codex handoff

The handoff log is `docs/session-state/`: one file per entry, so two open PRs never write the same lines (until
24 December 2026 every entry was prepended here, and each pair of open PRs conflicted).

- **Read** the newest entries before resuming work: `ls docs/session-state | tail -8`, then the ones that bear on your
  task. Everything before 24 December 2026 is one file, `2026-12-24-log-before-entry-files.md`, newest first.
- **Write** one new file per build, release, increment or retro: `docs/session-state/<YYYY-MM-DD>-<slug>.md`, with the
  ticket's number in the slug where there is one (`2026-12-24-697-retro-environment.md`). Start it with a `#` line
  saying what happened and where it stands. To correct an entry, edit its file; a later one never needs moving.
- **What Lane Staging and production serve** is on the release tickets, not here: `pnpm serving` prints the latest. An
  entry's "not released yet" was true the day it was written.
