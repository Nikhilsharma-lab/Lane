# Working in a git worktree

Agent worktrees live under `.claude/worktrees/` (git-ignored; lint and typecheck skip it).

## Setup

A ticket is built on a new branch cut from the base it names (`origin/main` unless it names an integration branch), in
a worktree of its own. The checkout a session opens in may sit on an unrelated branch far behind that base, and it may
be someone's work in progress, so leave it as it is.

1. Confirm the worktree is based on the branch you were told to build on (`git merge-base --is-ancestor <branch> HEAD`).
2. `.env.test`: Claude Code copies it in through `.worktreeinclude`. If the worktree was made another way and it is
   missing, copy it from the main checkout. Every checkout gets its own local test database
   (`src/test/test-database.ts`), so worktrees never share one.
3. Dependencies: `CI=true pnpm install --frozen-lockfile`. Without `CI=true`, pnpm stops to ask before replacing
   `node_modules` when no terminal is attached. Install into the worktree; a symlink to the main checkout's
   `node_modules` makes pnpm try to remove it.
4. `.env.local`, for anything that runs Next or Playwright: write it from the made-up template in
   `docs/agents/local-browser-checks.md` §2. Copy the main checkout's file only for a walk that needs real values,
   as §2 says.

## Commands

A worktree session's shell runs one plain command at a time. Put anything longer (a heredoc, a pipeline into `git`,
`source`, a `cd` into a computed folder) in a script file outside the repo and run it by path.

## Gates

While iterating, run the files you changed (`pnpm vitest run <files>`) and `pnpm typecheck`. The full `pnpm test`
takes about eight minutes; a slower run is usually a sleeping Mac or another suite running beside it, not a hang.

Before you report done, pass each job in `.github/workflows/test.yml`: `checks`, `test`, `e2e` (below) and, when you
add a route or client code, `bundle` (`pnpm build && pnpm bundle:check`). Run them again only if merging the base
branch brought in new commits.

CI also runs a small Playwright set on a local database (#579). `scripts/e2e/ci-specs.sh` runs the same set in a
worktree with made-up values only; hold the shared browser lock while it runs (`docs/agents/local-browser-checks.md`
§7).
