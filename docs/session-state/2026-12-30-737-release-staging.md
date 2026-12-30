# December 30: `main` (`bea8e010`) released to Lane Staging only (#737), no migration

Release ticket [#737](https://github.com/Nikhilsharma-lab/Lane/issues/737), at Nikhil's go-ahead in chat ("release to
lane staging only"), run by Claude. Record: `lane-build-notes/release-main-2026-12-30/`. A deploy only.

- **Lane Staging serves `bea8e010`** (`dpl_9sjebH9teb2h1NbGuA8uwCx3mYcZ`), from `b65f5133`. It carries #700 (#733),
  #701 (#735) and #702 (#736), and #731, #732 and #734, which change no app code. All seven bug PRs from #685 are on
  Lane Staging.
- **Production was not touched:** it serves `b65f5133` (#730), with #696, #697 and #699. #700, #701 and #702 wait for
  Nikhil's production go-ahead.
- **Checked on staging, no retries:** the build-line probe (`bea8e01`), #670's walk, `request-section-headings`,
  `touch-targets`, `request-preview-offline` and `request-list-follow-ups`. `request-bar-close-jump` stays out there
  (it seeds released Requests); GitHub CI passes it.
- **Rollback:** `vercel rollback dpl_ALmAsZ7AgfPvbLqmhhStewDmD4v6` (`b65f5133`).
- **The staging checks ran from a worktree at the build commit** with `.env.staging.local` linked in from the main
  checkout and the made-up `.env.local`. `vercel link` writes a `.env.local` into the folder it links: delete it from
  the archive before deploying.
- **Next:** spec #715's tickets. #716 (the list's rows) is being built on `feat/716-title-first-rows`; #718 is also
  unblocked.
