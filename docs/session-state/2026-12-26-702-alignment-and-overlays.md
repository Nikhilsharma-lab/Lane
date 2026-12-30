# December 26: follow-up rows and group counts line up, and the offline line, the guide's footer and the phone menu stop covering or shifting the page (#702), built; its PR is open

Issue [#702](https://github.com/Nikhilsharma-lab/Lane/issues/702), the last of the seven bug PRs from #685. Branch
`fix/702-alignment-and-overlays` (on `530cbec8`), in an agent worktree. Nikhil's calls on L9 and L12 and the R5
finding are in [the issue's comment](https://github.com/Nikhilsharma-lab/Lane/issues/702#issuecomment-8066072436).
Notes, run scripts, walk logs and screenshots: `~/Documents/Work/lane-build-notes/702/`.

- **Built:**
  - **L8:** a nested follow-up's ↳ mark has a column of its own beside the Triage row's first line, so the name, the
    title and the meta line start at one edge.
  - **L11:** while Open's header holds its +, every other group header keeps the +'s width free, so every count ends at
    one edge. The list's loading placeholder draws a count bar ending there too (the Admin and Member shape; a Viewer,
    who has no +, sees the loaded counts 36px further right, 44px on touch).
  - **L9 (Nikhil's call):** while the beta note shows, the offline line sits just below it (CSS anchor positioning);
    without the note, or in a browser without anchor positioning, it stays at the top. On a phone it sits over the
    middle of the page bar, which was accepted.
  - **L12 (Nikhil's call):** at 640px and below, File your first Request takes a full-width row of its own under the
    guide's other buttons, which share the row above. Intake's guide (no File button) keeps one row.
  - **R5 (finding):** not the scroll lock. Before #696 the phone bar was 9px wider than the pane, and opening More
    actions scrolled the page area 9px sideways; #696 fixed it. This adds a regression check only.
- **Checked locally:** typecheck, lint, biome, `design:check` and `bundle:check` pass. Each new e2e check was red on
  `main`'s code and is green (follow-ups, beta bar on the production build, first run at 390, the phone pane). Walked
  on Copperline as Priya, Hannah and Omar, light and dark, 390 / 768 / 1024 / 1440, reduced motion, on the production
  build. The Mac slept through the full unit suite and the CI e2e set (lid closed, on battery): every failure was a
  timeout and changed between runs, so CI's `test` and `e2e` jobs are the word on those.
- **Not done:** a physical phone, WebKit, and the Lane Staging check after merge.
- **Next:** review and merge the PR, check on Lane Staging, then production takes the seven bug PRs at Nikhil's word.
