# Lane — AGENTS.md

> This file is one page on purpose. The last version was 250KB. That file _was_ the over-scoping.
> If this file grows past one page, something has gone wrong.

## What Lane is

Lane's foundations are **one source of truth for the product/journeys** and **goal versus actual result**, per Request and quarter/year. Optional reviewers advise before pickup and never gate it; the submitter owns results/closure. Documented exceptions stay outside measured-impact totals. Target authority: `REQUIREMENTS.md` (2026-10-06); this is not all implemented.

## Current implementation — target contract is in REQUIREMENTS.md

A person creates or joins a workspace, picks a profile label (PM, Designer or Developer; it grants nothing) and files
Requests through Intake, where the AI gate classifies each as a **problem**, a **solution** or a **hybrid**, and refuses
**unclear** text. Every role shares one board: **Open → In progress → Done → Measuring → Closed**. The confirmed target
(optional reviewers, readiness, Requester-owned closure, follow-ups) is in `REQUIREMENTS.md` §§4–5 and is not all built.

## The only screens that exist in the MVP

1. **Auth**: login, signup, forgot and reset password, accept-invite (`/invite/[id]`).
2. **Onboarding**: join or create a workspace, pick a role, then the first run on Requests.
3. **Intake**: the New Request form and the AI gate.
4. **Requests**: the one workspace-wide board, with the workspace search pane and saved views.
5. **Request detail**.
6. **Inbox**.
7. **Settings**: Members, Profile, Metrics, Notifications (and the unsubscribe page), Slack and Billing. The
   workspace's name and Leave are rows in Settings. Nothing else under settings.

Roles are Admin, Member and Viewer; Guest is retired. Public or anonymous Intake is deferred.

If a screen isn't on this list, it does not get built without an explicit written decision from Nikhil first. Before
changing what a screen holds, read `docs/agents/screens.md`: each screen's contents, the Viewer rule and the approval
behind each.

## Vocabulary (locked — never rename)

`GLOSSARY.md` is the locked vocabulary: Request, Intake, Request status, people, profile labels, workspace
roles, reviewing, closing, and reserved and retired words. Use its terms in code, copy, issues and tests.

## Stack

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind v4 · Arc UI (shadcn CLI is registry transport only) · Better Auth (accounts, sessions, workspaces, memberships, roles, invitations; inside Lane, ADR 0008; production since the cutover on 2026-12-04, increment 6) · Supabase (Postgres + private attachment storage only; production + free Lane Staging project; migrations run on staging first) · Drizzle ORM · Vercel (Hobby; separate production + staging projects) · Anthropic via Vercel AI SDK (intake gate uses `claude-haiku-4-5`, see `src/lib/ai/triage.ts`).

## Agent skills

For issue/spec work, use GitHub Issues in `Nikhilsharma-lab/Lane`; read `docs/agents/issue-tracker.md` and `docs/agents/triage-labels.md`. For domain exploration, read `docs/agents/domain.md`. Build a ticket on its own branch in a git worktree, whatever branch the session opened on: read `docs/agents/worktrees.md`. For code review, read `CODING_STANDARDS.md`.
`docs/adr/` records why Lane made its hard-to-reverse choices (identity, Request status, closure, reviewers,
design tools, profile labels, theme); read the matching record before changing one.

## Working rules (the part that actually matters)

- **Pace to comprehension, not output.** v1 was 873 commits in two months — ~13/day. That pace is how the mess happened. If Nikhil can't explain in plain English what shipped, it shipped too fast.
- **One user-touchable thing per week.** "Real" = a person could open the app and use it. Refactors and plumbing don't count.
- **Read before writing.** Never change a file without reading it first.
- **Product UI authority: Arc UI only.** `DESIGN.md` and the official Arc/Arc Pro skills in `.claude/skills/` control components, tokens, typography and motion; `DESIGN.md`'s Approvals section records what Nikhil approved beyond Arc (Linear interactions, the Linear primitives, the MVP launch plan's defaults). Use actual Arc registry/MCP source and preserve documented APIs. Preserve working data, permissions, draft/upload recovery and auth flows. Verify production components in the running app and with tests, including keyboard, responsive and edge states. **Theme file (ADR 0007):** every visual value lives in `src/styles/theme.css`; product CSS writes no design literals (`pnpm design:check`). For any change to colours, fonts, corners, shadows, sizes or motion, read `docs/design-system/theme-file.md`.
- **Signed-in browser checks:** walk a change signed in against a local database with `docs/agents/local-browser-checks.md` (local people in all three roles, made and deleted by the walk).
- **No new tables, routes, AI calls, or cron jobs without explicit written approval.** Default answer to "should we also build X" is no.
- **Same view for everyone.** PM/Designer/Developer profile labels grant no permissions or separate dashboards.
  Named Request participants/the Requester have scoped alignment/closure responsibilities; no Requester/admin bypass.
  Better Auth, running inside Lane with its tables in Lane's Postgres, is the one authority for accounts, sessions, workspaces, memberships, roles and invitations. No other Lane table duplicates membership, role or invitation state. Identity, the active workspace and the role come only from the server-side session and its membership row, never from client arguments. The one exception: `/unsubscribe` and `/api/unsubscribe` take the person and workspace from the email link's HMAC-signed token (#625, `src/lib/unsubscribe-token.ts`), and only to turn that workspace's notifications off. Roles: **admin | member | viewer** (a Viewer reads and comments, and changes no Request; #210, #660 on the integration branch).
- **Actions receive context for workspace, derive identity from the session.** Server actions take
  `{orgId}` from the page render; they must NOT call `ensureWorkspace`/`getWorkspace` to re-derive which
  workspace they're in. (This bug recurred three times — it lives here now so it stops.) **However,
  `userId` must NEVER come from client-passed arguments.** Server action arguments travel over HTTP and
  are forgeable. Identity, the active workspace and the role are derived inside the shared guards
  (`requireActiveMember` / `requireOwnerOrAdmin` in `src/lib/auth-guard.ts`) from the server-side session and its
  membership row, read only through the session seam `src/lib/session.ts` (#350; lint enforces it) — the httpOnly session cookie is
  unforgeable. Actions use the guard's returned `auth.userId` for every identity field (assignedTo, authorId,
  createdBy). No other Lane table duplicates membership, role or invitation state.
- **Deferred work is tracked in DEFERRED.md** (an index; the entries live in `docs/deferred/`), by trigger.
  Daily reviews feed it. Nothing deferred may vanish — pre-launch items are built or deleted before the first
  paying customer.
- **Migrations are canonical.** Schema files describe intent.
- **Decisions live in their canonical doc.** When Nikhil changes a decision, edit it into the canonical doc that states it (runbook, REQUIREMENTS, roadmap, ADR) in the same session; the plan issue links to it.
- **One record of production problems.** Before touching production for a problem, read `docs/operations/INCIDENT.md` and add a line (who, what, since when); remove it when the problem is closed.
- **This file is the primary repository instruction file.** `CLAUDE.md` is only a compatibility pointer.
- **Shared session handoff:** read `docs/SESSION-STATE.md` before resuming Claude or Codex work, and keep one editing session per checkout. Every build, release, increment or retro adds a dated entry file under `docs/session-state/`, in its own PR or a follow-up handoff PR.

## Do NOT build (these sank v1 — they are banned until there is a paying customer asking)

Figma integration · morning briefings · weekly digests (the email digest of unread Inbox items, #613, is not one) · any cron job (the exceptions: the email digest job, `GET /api/inbox/digest` (#613, #626), every 5 minutes once Lane is on Vercel Pro, unscheduled and switched off until Nikhil approves email (#628); and `.github/workflows/redis-keepalive.yml`, a daily GitHub Actions ping that stops Upstash archiving production's Redis, approved by Nikhil 2026-12-06) · Slack beyond Slack DMs of notifications (#207, #620; no channel posts, events, slash commands or capture) · radar · stickies · initiatives ·
reflections · insights / design-ROI · prediction-confidence · handoff briefs ·
iteration summaries · PM calibration · multi-workspace · published views · the Year-2 PM and Year-3 Research roadmap ·
the 5 design stages (Sense/Frame/Diverge/Converge/Prove) and all phase/kanban/track enums · the `user_functional_tags` table (role lives on `profiles.role`).

The confirmed Request success/readiness/outcome/follow-up contract supersedes the old impact/outcome ban only for focused planning; implementation still requires approval. Integrations and agentic operations remain deferred. Individual scores and rankings are permanently refused.

## FREE BETA → FIRST PAYMENT — do not skip

> Decision (2026-07-12): run a non-commercial beta with up to 20–30 free users on the free tiers. No payment
> may be accepted on Vercel Hobby. Upgrade before the first payment, or earlier if beta data becomes valuable
> enough that losing it would materially hurt. Until managed backups exist, take and verify a manual database
> export before every migration; run and verify migrations on staging before production.

- [x] **Split prod / staging.** Lane Staging (`https://lane-staging.vercel.app`) and production are separate
      Supabase and Vercel projects. Both moved from Clerk to Better Auth after verified exports: staging on
      2026-11-30 (gate passed 2026-12-03), then production on 2026-12-04, accepted that day after the smoke test.
      Evidence: [runbook](docs/operations/better-auth-cutover.md) and its cutover log,
      [#420](https://github.com/Nikhilsharma-lab/Lane/issues/420). Clerk was retired on 2026-12-09 (increment 7):
      production's `0056` ended the Clerk rollback that day, then its env vars, DNS records, app and account went.
      The production freeze ends when the closing docs PR (#548) merges; production takes feature work again.
      Migrations run on STAGING first, are verified there, and only then may be promoted to production.
- [ ] **Supabase Pro** — required at the trigger for managed daily backups. PITR is a separate paid add-on and
      requires its own explicit cost decision; do not describe it as included in Pro.
- [ ] **Vercel Pro** — required before accepting the first payment; Hobby remains free-beta/non-commercial only.
- [x] **Custom domain** — `app.uselane.app` is production; `www.uselane.app` permanently redirects to it.
- [x] Confirm deployed workspace isolation before anyone real signs up. Production's smoke test (2026-12-04,
      runbook 6.2 step 4): two fresh workspaces can't see each other's Requests, members or files.

## Roadmap & phases

- **Current phase: MVP launch plan accepted 2026-10-10; Phases 0, 1a and 1b done; the creation-to-outcome sketch signed 2026-10-11; Phase 2 (page by page, starting with 2.0 app frame and states) is current.** The sequence, budgets and decisions are in `docs/superpowers/plans/2026-10-10-mvp-launch-linear.md`. Shipped since 2026-10-06: the Goal (then called Expected impact), saved Request codes (`0017`), Ask for review (`0018`, retired 2026-10-18: design reviews and decisions stay in Figma; Lane keeps design links only), saved priority (`0019`), the Linear visual system in production, and the Requests list polish.
  Current implementation is not the confirmed target pipeline. Release evidence remains in the cutover plan;
  operational gates and the alignment-first sequence live in `lane-roadmap.md` §3.
  Full sequence + the thesis filter (adopt / reconceive / refuse) live in `lane-roadmap.md`.
- **Canonical planning docs** (re-read at the start of a new phase): `REQUIREMENTS.md` (product behaviour and decision status; an index: read it and the parts your work touches), `lane-roadmap.md` (sequence),
  `conventions-plan.md` (IA / roles / invites wiring), `phase-0-ux-skeleton.md`
  (journeys / screens / states).
- **Phase checkpoint (so later phases aren't forgotten):** a phase is done only when it ships AND real design
  leads are using it. Then re-read `lane-roadmap.md`, confirm validation and select the next bounded increment.
  The target contract is confirmed, not all implemented; real use informs later release order. Unrelated apps
  and agents remain hypotheses. Do not turn this contract into a single large build.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
