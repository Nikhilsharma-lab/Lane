# December 30: the Requests list's toolbar, status menu, group headers and empty lines read quietly (#717), built; its branch waits for the integration merge

Issue [#717](https://github.com/Nikhilsharma-lab/Lane/issues/717), the second list ticket of spec
[#715](https://github.com/Nikhilsharma-lab/Lane/issues/715), after #716. Branch `feat/717-toolbar-status-menu`, cut
from the integration branch `feat/715-requests-polish` (at `2d9b49b8`), in an agent worktree. Notes, run scripts,
suite logs and screenshots: `~/Documents/Work/lane-build-notes/715/717/`.

- **Built:**
  - **The status filter is one menu** (`tasks/status-menu.tsx`, replacing `status-pills.tsx`): an Arc
    `DropdownMenu` whose trigger is an Arc ghost `Button` with the view's glyph, its full name, its count and a
    chevron, the same at every width; "Due soon or overdue" reads whole at 390. The menu opens under the button and
    lists every view with its glyph and count, the current one checked; the items stay `menuitemradio` (A29) and read
    their count in words ("Open (3 Requests)"). The chip row, its measuring copy and the "N more" fold are gone.
  - **Counts within the shown Project, exact** (decision 2 on spec #715). The list read's finished-count subquery
    (`finishedCountsOf`) now also counts Due soon or overdue and groups by Project, in the same statement; no new
    table, route or read. `status-view-counts.ts` gives the menu each view's count; `listViewModel` uses the same
    per-Project counts for a Project page's group headers (on the page or added from Add filter), and Measuring's
    header in Due soon or overdue counts the server's due ones, so the menu and the headers agree past the newest 50.
    Add filter's Status hints use the same counts.
  - **Toolbar:** the title filter, Add filter, Display, a rule, then the preview toggle and the summary, all Arc ghost
    icon buttons with their own glyphs (A214's funnel kept) and tooltips; the summary gained a `title` like the
    others. Arc adaptations (logged in `log-touch-targets.md`, hashes updated): `DropdownMenu` items take `meta`
    (read with the label) and the menu takes `align`; `FilterMenu` takes `triggerVariant`.
  - **Group headers** (decision 1): the chevron, the name and a bare `--text-muted` count right beside it, no bar;
    the row's name keeps the count in words. Every header keeps the + cell, empty but on Open's. This replaces #702's
    L11 (counts at one right edge) in CSS and in `request-list-follow-ups.spec.ts`.
  - **Empty lines:** `ListEmptyState`'s icon draws `--text-muted` (`list-empty-state.module.css`), never a status's
    ink; words unchanged. The first-run welcome was checked on the new toolbar row and is unchanged.
  - The list's placeholder draws one status button, the five icons with the rule, and the bar-less header.
- **Tests:** `status-menu-first-render.test.ts` (UI config) renders the real list on `/` and on a Project page: one
  button with the full name and count, every view with its count as radios, counts within the Project matching the
  headers, and the headers' bare count. `list-view-model.test.ts` adds per-Project and due header counts;
  `loaders-lists.test.ts` checks the read's per-Project and due counts. All three were red on the base. Rules with an
  ID: A224 and A215 test titles say "status view" now; A29 holds; A225's skeleton check follows the status frame.
  The empty-lines, title-filter, follow-ups, list-remembers-place, stale-frame and perf specs follow the new markup;
  the empty-lines spec also checks the empty line's icon ink and the menu at 390, 768, 1024 and 1440.
- **Docs:** `request-pane-composition.md`'s list section, the arc-sources log and ledger, `current-scope.md` §10; the
  pre-launch deferral "Faint status pills overlap Request rows at 390px" moved to `resolved.md` (the pills are gone),
  with a note in `main-compatibility.md`.
- **Calls made while building (for Nikhil):**
  - The server can't filter by Project (the browser does, plan item 1.10), so "the count query gains the Project
    filter" is built as the same subquery grouped by Project, from which the browser takes the shown Project's.
  - Due soon or overdue's count comes from that query too, so "every view's count is exact" holds for it.
  - Counts follow the Project only, not an added title or label filter. Open and In progress count the loaded rows,
    so past the 200-Request cap they undercount, as the list does.
  - The count is read in words in the menu and the button ("Open (3 Requests)"): the parentheses keep the name and
    the count apart the same way in every browser.
  - The menu opens under the button (Arc's `align`), not over the sidebar; the check column is kept on every item so
    the counts line up.
  - The trigger uses Arc Button's plain label change, not its blur, with reduced motion respected as Arc does.
  - `list-title-filter-and-search.spec.ts`'s A27 check expected the toolbar buttons to look 44px on touch, which
    #634's 32px touch size changed; it now checks the 32px look and the 44px tap area.
- **Checked locally (every gate run, and its result):**
  - `pnpm typecheck`: pass. `pnpm lint` (oxlint and the token budget): pass, warnings only, none new.
    `pnpm exec biome ci`: pass. `pnpm design:check`: pass (the Arc source check counts the three adapted files).
  - `pnpm test:ui`: pass, once `requests-workspace-properties.test.ts`'s SQL shape follows the grouped counts. Full
    `pnpm test`: 473 files passed, 2 skipped; 5,271 tests passed, 1 skipped.
  - `pnpm build` with the Turnstile test key, then `pnpm bundle:check`: pass (no route grew more than 2 KB).
  - On the production build, holding the lock: `request-rows-and-empty-lines-empty-lines`,
    `request-rows-and-empty-lines-rows`, `list-title-filter-and-search`, `request-list-follow-ups`,
    `list-remembers-place`, `stale-frame` and `request-preview-beside-list`: 16 passed.
  - `scripts/e2e/ci-specs.sh` with `LANE_E2E_START=1` and `LANE_E2E_CHANGED_SINCE=origin/feat/715-requests-polish`:
    24 passed, 4 skipped (skipped by the specs' own switches), and the changed `request-list-follow-ups` passed its
    three extra runs. An earlier run failed 15 tests on `CONNECT_TIMEOUT localhost:5432` while the Mac lost its
    network and then hung; it was killed and re-run.
  - After merging `origin/feat/715-requests-polish` (#718's six commits; the `dropdown-menu.tsx` conflict was
    resolved by keeping #718's `link` and this ticket's `meta` and `align`, with a new hash), every gate above was run
    again. Typecheck, lint, biome, `design:check`, the build, `bundle:check`, the seven specs (16 passed) and the CI
    set (24 passed, 4 skipped, follow-ups three more times) all pass. Full `pnpm test` (2 January): 5,324 passed and
    1 failed. The failure is `request-timeline-model-steps.test.ts`'s "zone-free day", which expects "1 Oct" for a
    2026 date. Now that the year has turned, the timeline adds "2026", so the test fails on any branch from
    1 January 2027. It isn't in this ticket's files and was left as it is.
  - `e2e/first-run.spec.ts`: fails at "Invite teammates" ("The invitation couldn’t be sent"), because the made-up
    `.env.local` has no Resend key. This failure is in the send itself, not in the list.
  - The walk (a throwaway spec, deleted): Ada Admin, Mina Member and Vera Viewer, light and dark, at 390, 768, 1024
    and 1440, with reduced motion on. It covered the list, the status menu open, a Project page in Due soon or overdue
    with its menu, the empty Closed line, and the first-run welcome in an empty workspace. At 1440 it went by
    keyboard: focus the button, Enter opens the menu on the checked view, arrows move, Enter picks Done, and focus
    returns to the button, named "Done (56 Requests)" with the header "Done, 56 Requests" (55 of them past the newest
    50). Screenshots are in `~/Documents/Work/lane-build-notes/715/717/`.
- **Not done:** `e2e/first-run.spec.ts` past its invitation step: the send needs Resend's key, which this worktree's
  made-up `.env.local` doesn't hold (copying it was refused). VoiceOver itself, a physical phone, WebKit, and the Lane
  Staging check after merge.
