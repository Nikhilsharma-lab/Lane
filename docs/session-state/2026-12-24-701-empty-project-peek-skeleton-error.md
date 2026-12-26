# December 24: the Project's empty line offers New Request, the preview's skeleton keeps the side panel's place, and its error names the Request (#701), built; its PR is open

Issue [#701](https://github.com/Nikhilsharma-lab/Lane/issues/701), the fifth of the seven bug PRs from #685. Branch
`fix/701-empty-project-peek-skeleton-error` (on `53771238`), in an agent worktree. Notes, run scripts, suite logs and
before/after screenshots: `~/Documents/Work/lane-build-notes/701/`.

- **Built:**
  - **L4:** an empty Project page's line ("No Requests in this Project yet") offers New Request, into that Project, to
    Admins and Members; a Viewer gets the heading alone, with no button and no "Create a Request" sentence. The
    other empty lines ("No Requests without a Project", "No Requests yet") are unchanged.
  - **P3:** where the loaded preview docks the side panel (`dockPanel`, unless folded with `]`), its skeleton draws
    the panel's box, so the reading column stays the same width when the Request lands (1440: 483px before and
    after; on `main` 803px, then 483px). The Inbox preview, which doesn't dock, is unchanged.
  - **P5:** the preview's error bar names the Request by its code (the list's row, or the Inbox item, which now passes
    its `requestNumber`), falling back to "Request" as the loaded bar does; the error uses `CircleAlert`, the icon of
    Lane's error pages; and an `online` event reads the Request again, with no Try again (which stays for other
    failures).
- **Checked locally:** typecheck, lint, biome, `design:check`, the full unit suite (5,249 passed, 1 skipped),
  `bundle:check`, and the CI e2e set on the production build with the new `e2e/request-preview-offline.spec.ts`
  (now in it). `request-rows-and-empty-lines-empty-lines.spec.ts` (Admin, Member, Viewer on the empty Project) and
  `frame-loading.spec.ts` (the column's width, skeleton to loaded) were extended and pass; both new checks were red on
  `main`'s code. Walked on Copperline as Priya (Admin), Hannah (Member) and Omar (Viewer), light and dark, 390 / 768 /
  1024 / 1440, reduced motion, by keyboard (Tab to New Request, Enter opens the composer, Escape returns focus).
- **Not done:** a physical phone or any WebKit run, and the Lane Staging check after merge.
- **Next:** review and merge the PR, check on Lane Staging after merge, then the next bug PR from #685.
