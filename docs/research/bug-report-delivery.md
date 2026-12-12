# Research: filing bug reports as issues in Nikhilsharma-lab/Lane (#594)

Question (as narrowed by Nikhil, 2026-12-12): bug reports go to issues in `Nikhilsharma-lab/Lane` itself, and the repo becomes private at launch. How does a Lane server action file one? What can be done with screenshots? What changes when the repo turns private? What needs approval under AGENTS.md, and what does the privacy policy need to say?

Scope: findings only. No product code changed. This file is on the throwaway branch `research/bug-report-delivery` and is never merged. Snapshot: `main` at `5c51896e`. Read on 2026-12-12.

Nothing here is a decision. #595 is where Nikhil decides.

## Short answer

| Question | Finding |
|---|---|
| Can a server action file an issue? | Yes. One `POST /repos/Nikhilsharma-lab/Lane/issues` with a token that has **Issues: write** ([GitHub, permissions table](https://docs.github.com/en/rest/authentication/permissions-required-for-fine-grained-personal-access-tokens)). No new route and no new table. |
| Token | **Fine-grained PAT**: one secret, can be limited to this one repo, can last up to 366 days or never expire, and acts as Nikhil. **GitHub App**: three values (App ID, private key, installation ID), signs a JWT for a token that lasts 1 hour, and issues show as a bot. Both get 5,000 requests an hour. |
| Labels | The `labels` field is "silently dropped" unless the token's user has push access ([Create an issue](https://docs.github.com/en/rest/issues/issues#create-an-issue)). Test this once on staging for whichever token is picked. |
| Screenshots | The REST API has no way to attach a file to an issue. While the repo is public, two options keep screenshots unreadable to the public: (a) keep them in Lane's private Supabase bucket and write only their storage path in the issue, or (b) link to an authenticated Lane route that only Nikhil can open. Signed URLs, commits to a branch and GitHub's own attachments are all readable by anyone while the repo is public. |
| The report text itself | While the repo is public, **everything in the issue is public**: the text, the reporter's name and email, the workspace name. The feature should refuse to send unless GitHub says the repo is private (see 1.6). |
| When the repo goes private | Four things break or change on GitHub Free: branch protection on `main` stops being available, Actions stops being free (Lane used about 2,250 minutes in the last 30 days against roughly 2,000 included), secret scanning and push protection go, and Vercel Hobby deploys only commits authored by Nikhil. Details in section 3. |
| AGENTS.md approvals | No new table, cron job or AI call. No new route if images are read in the Supabase dashboard (option a). Option b adds a route. Also needed: a new secret in two Vercel projects, a storage path for screenshots, and a privacy-policy change that names GitHub. |

---

## 1. Filing an issue from a Lane server action

### 1.1 The call

`POST /repos/{owner}/{repo}/issues` takes `title` (required), `body`, `labels`, `assignees` and `type` ([Create an issue](https://docs.github.com/en/rest/issues/issues#create-an-issue)). The docs don't state a maximum length for `body`. Lane should set its own cap on the reporter's text, well under any API limit.

This would follow the pattern Lane already uses for email (`src/lib/messenger.ts`): a plain `fetch` with a timeout that returns `{ ok } | { ok: false, reason }` and never throws. It needs no SDK. A GitHub App would need JWT signing, which means either a new dependency (`@octokit/auth-app`) or hand-written RS256 signing with `node:crypto`.

**Who can send.** The map says all four roles see Report a bug. So the action's guard must let Viewers through. Identity, workspace and role come from the session (`src/lib/auth-guard.ts`), never from the client (AGENTS.md). The page address, browser and build are the only fields the client supplies. The workspace name, reporter name and email are read on the server.

### 1.2 Fine-grained PAT or GitHub App

| | Fine-grained personal access token | GitHub App installation token |
|---|---|---|
| Permissions | Issues: write. Choose Metadata: read too if the action checks visibility (1.6). Labels and assignees need push access (1.4). | The same, set on the App. Each token can be narrowed further with the `repositories` and `permissions` body parameters ([installation tokens](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app)). |
| Repo scope | "Only select repositories" → Lane ([managing PATs](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens)) | Install the App on Lane only |
| Lifetime | Up to 366 days, or none ("Infinite lifetimes are allowed but may be blocked by a maximum lifetime policy", same page). A token with an expiry needs a rotation reminder. | Each token "will expire after 1 hour". Lane would mint a new one per report (or cache it for under an hour). The App's private key doesn't expire. |
| Secrets in Vercel | 1 (the token) | 3 (App ID, installation ID, private key PEM) |
| Code | One `fetch` | JWT signing, `POST /app/installations/{id}/access_tokens`, then the issue `fetch`. GitHub warns that tokens minted from 27 April 2026 may use a longer `ghs_APPID_JWT` format, so code must not assume a 40-character token (same page). |
| Who the issue is from | Nikhil. GitHub only emails you about your own activity if you turn on "Your own updates" ([notifications](https://docs.github.com/en/account-and-profile/managing-subscriptions-and-notifications-on-github/setting-up-notifications/configuring-notifications)). | `<app-name>[bot]`. Nikhil gets the usual watcher notifications. |
| If it leaks | Anyone with the token can file and edit issues as Nikhil on Lane, within the permissions chosen | The same, as the bot, for at most an hour per token. The private key is the long-lived secret. |
| Rate limit | 5,000 requests an hour, shared with every other request made with Nikhil's tokens | 5,000 an hour for the installation, rising for installations with more than 20 repos ([rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api)) |

### 1.3 Rate limits and floods

GitHub's secondary limits for content-creating requests are "no more than 80 content-generating requests per minute" and "no more than 500 content-generating requests per hour" ([rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api)). If a `retry-after` header comes back, don't retry before it expires. Without one, wait at least a minute. Pilot volume is far below these limits.

GitHub's limits don't stop one person sending fifty reports. Lane already counts per-person actions in Upstash (`src/lib/rate-limit.ts`, the AI review's 5 a minute under `lane:ratelimit:ai`). A bug-report counter would be another key prefix on the same store, with no new provider. The map leaves "what stops a flood" open, and this is the existing tool for it.

### 1.4 Labels

- The `bug` label already exists on Lane ("Something isn't working"). A separate `bug-report` label (made once by hand) would tell reports from pilot users apart from bugs Nikhil or agents file. `docs/agents/triage-labels.md` defines Lane's triage labels, so a new label should be added there.
- Labels on create need the token's user to have push access, and are "silently dropped otherwise" ([Create an issue](https://docs.github.com/en/rest/issues/issues#create-an-issue)). Nikhil's PAT has push access. For a GitHub App, the docs don't say how this rule applies. Either way, test it once: file one issue on staging and read its labels back.
- An environment label (`staging` or `production`) separates staging tests from real reports if both projects file into the same repo.

### 1.5 What the issue body carries

The map's decision (2026-12-12) lists: the reporter's text and images, page address, workspace name, reporter's name and email, browser, Lane build. Nothing else. No session recording and no console capture.

| Field | Source |
|---|---|
| Text | The popup. Capped by Lane. |
| Page address | The client's `location.pathname`. Leave out the query string, the same rule Speed Insights follows in the privacy policy. A path can contain a Request id. |
| Workspace name | The server, from the session's active workspace |
| Reporter name and email | The server, from the session (`profiles`) |
| Browser | The client's user agent string, as sent. The popup shows it to the reporter before sending. |
| Lane build | `VERCEL_GIT_COMMIT_SHA` on the server (already used as the GlitchTip release in `src/lib/error-reporting.ts`) |
| Environment | `VERCEL_ENV`, or which Vercel project sent it |
| Screenshots | Storage paths or Lane links only (section 2) |

Two hazards come from putting user text in a GitHub issue. Both apply even after the repo is private:

- An `@name` in the text would notify that GitHub user, and `#123` or `owner/repo#1` would add a backlink to another issue. Putting the reporter's text inside a fenced code block, with backtick runs in the text neutralised, is the usual guard. Mentions inside code are not linked, but GitHub's docs don't say so outright, so check it in the same staging test.
- Fixed text in the title (for example "Bug report from <workspace>") avoids putting the reporter's text into notification subjects. Whether the title includes any of their words is Nikhil's call.

### 1.6 Refusing to file while the repo is public

The map says nothing a pilot user sends may land in a public issue. Lane can check this on the server before every send: `GET /repos/Nikhilsharma-lab/Lane` returns `private` (today `gh api repos/Nikhilsharma-lab/Lane --jq .visibility` gives `public`). If the repo isn't private, the action refuses and sends nothing. That costs one extra request per report and Metadata: read on the token. An on/off env switch in `src/lib/feature-switches.ts` (the existing pattern) is the other half: off by default, like `LANE_EMAIL_DELIVERY`.

Making the repo private later doesn't hide anything that was already public. Existing public forks stay public in a separate network ([repository visibility](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/managing-repository-settings/setting-repository-visibility)). Lane has 0 forks today (`gh api repos/Nikhilsharma-lab/Lane`).

### 1.7 Where the secret lives

- Production and Lane Staging are separate Vercel projects (AGENTS.md), so each gets its own value. Adding it is Nikhil's write, as with `NEXT_PUBLIC_SENTRY_DSN` (`docs/operations/error-monitoring.md`).
- Store the token as a Vercel **Secret** variable, which is "write-only after saving" ([Vercel, Config and Secret variables](https://vercel.com/docs/environment-variables/sensitive-environment-variables)). The optional team policy "Separate Production Secret Values" would require production to use a different value from other environments.
- Staging can either use its own token and a `staging` label, or leave the switch off. Local `.env.local` stays without a token, so local runs file nothing. `.env.example` documents the names, and the boot check (`src/lib/env.ts`) can warn when only half the configuration is set, as it does for auth email.

---

## 2. Screenshots

The issue REST endpoints take no file. GitHub's attachments page describes uploading only through the browser, and from the command line with GitHub CLI. Its limits are 10 MB for images and GIFs and 25 MB for other files. For public repositories, uploaded files "can be accessed without authentication". In private repositories, "only people with access to the repository can view the uploaded files" ([attaching files](https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/attaching-files)).

| Option | How it works | Readable by the public while the repo is public? | After the repo is private | Needs |
|---|---|---|---|---|
| **a. Private Supabase bucket, path only in the issue** | The browser uploads straight to Supabase with a signed upload URL (`signUpload` in `src/lib/attachment-storage.ts`, the Intake pattern). The issue lists storage paths such as `bug-reports/<report-id>/1.png`. Nikhil opens them in the Supabase dashboard's Storage browser. | **No.** The issue holds only a path. | No | A storage path (2.1). No route, no table. |
| **b. Private bucket plus an authenticated Lane route** | The issue links to, for example, `app.uselane.app/bug-reports/<id>/1`. That route checks the session belongs to the operator and redirects to a 60-second signed download URL (the `signDownload` pattern). | **No.** The link is public, but the route refuses everyone except Nikhil. | No | A **new route**, plus an operator check Lane doesn't have today: an allow-list, since no Lane role means "operator" and AGENTS.md says same view for everyone |
| c. Private bucket, signed URLs in the issue | `createSignedUrl(path, expiresIn)`. `expiresIn` is "The number of seconds until the signed URL expires", with no documented maximum ([supabase-js](https://supabase.com/docs/reference/javascript/storage-from-createsignedurl)). | **Yes**, for anyone who reads the issue before the link expires. A long expiry is a long-lived public link. A short one dies before Nikhil reads it. | Same trade-off, but only collaborators see the link | Nothing new |
| d. Commit images to a branch | `PUT /repos/{owner}/{repo}/contents/{path}` needs Contents: write ([permissions](https://docs.github.com/en/rest/authentication/permissions-required-for-fine-grained-personal-access-tokens)) and takes the file as base64 in JSON ([contents API](https://docs.github.com/en/rest/repos/contents#create-or-update-file-contents)). | **Yes, permanently.** It stays in git history and in any fork. | Collaborators only, but deleting a screenshot (a deletion request) means rewriting history | A broader token. Images pass through Lane's function (2.2). Each push to that branch triggers a Vercel preview build (`vercel.json` turns off deploys only for `main`), and bot-authored commits fail on Hobby once the repo is private (3.3). |
| e. GitHub's own attachments | Browser or GitHub CLI only, not REST | **Yes** ("can be accessed without authentication") | Collaborators only | Not reachable from a server action |

Only (a) and (b) keep screenshots unreadable to the public while Lane is public. (a) adds nothing but a storage path. (b) is easier to use: Nikhil clicks a link instead of finding a path in the Supabase dashboard. But it costs a route and an operator rule, and both need Nikhil's written approval.

### 2.1 Storage path for option a or b

- The bucket `request-attachments` is private, with a 10 MB per-file limit, and already accepts PNG, JPEG and WebP (`scripts/configure-request-attachments-bucket.mjs`). Supabase Free caps any file at 50 MB globally ([file limits](https://supabase.com/docs/guides/storage/uploads/file-limits)). Free storage is 1 GB in total ([billing](https://supabase.com/docs/guides/platform/billing-on-supabase)), shared with Request attachments.
- Today's object paths are `<org_id>/<request_id>/<attachment_id>` (`docs/operations/account-deletion/where-data-lives.md` §1.3). A `bug-reports/` prefix in the same bucket, or a second bucket, would need to be added to that document, to the deletion procedure (a deleted person's screenshots and issues) and to the cutover kit's `empty-bucket` command (`scripts/cutover/commands/empty-bucket.mts`).
- AGENTS.md lists Supabase as "Postgres + private attachment storage only". Bug-report screenshots aren't Request attachments, so Nikhil should approve the storage use explicitly.
- Without a table, nothing tracks an upload that never became a report (the reporter closed the popup). Intake has machinery for this (`src/lib/unfinished-uploads.ts`, backed by `request_attachments`). A cleanup job would be a cron job, which AGENTS.md bans. Options: delete from the popup when it's dismissed, leave rare orphans, or upload only at Send.

### 2.2 Size limits by route

- **Browser → Supabase (a, b, c):** the file doesn't pass through Vercel. Limits: 10 MB a file (the bucket), 50 MB (Supabase Free's global cap), 1 GB in total.
- **Through Lane's function (d, or any base64 approach):** Next.js caps Server Action bodies at 1 MB by default (`serverActions.bodySizeLimit`; `node_modules/next/dist/docs/01-app/02-guides/server-actions.md`). Vercel caps function request bodies at 4.5 MB. The 20 MiB beta needs Pro's 4 GB memory ([Vercel function limits](https://vercel.com/docs/functions/limitations)). Base64 adds about a third.
- The count limit (for example 3) is a product choice for the popup ticket. Intake's own is 5 files, 10 MB each, 25 MB together (`src/lib/request-attachments.ts`).

---

## 3. When the repo turns private

The owner `Nikhilsharma-lab` is a **User** account (`gh api users/Nikhilsharma-lab --jq .type`).

### 3.1 Branch protection on `main`

`main` requires the `checks`, `bundle` and `test` status checks today (`gh api repos/Nikhilsharma-lab/Lane/branches/main/protection`). Protected branches are available "in public repositories with GitHub Free", and in private repositories only with GitHub Pro, Team or Enterprise ([about protected branches, Enterprise Cloud docs](https://docs.github.com/en/enterprise-cloud@latest/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches); the Free/Pro split is stated in [the older page's availability line](https://docs.github.com/en/enterprise/2.13/user/articles/about-protected-branches)). The launch plan already says this (`docs/superpowers/plans/2026-10-10-mvp-launch-linear.md`, item 7 and decision 8.7): "If the repo goes private, add GitHub Pro or move to an org on Team so that item 0.1 keeps working."

### 3.2 GitHub Actions minutes

- Standard GitHub-hosted runners in public repos are free. Private repos on GitHub Free get $12 of compute a month, about 2,000 minutes on Linux 2-core at $0.006 a minute, and 500 MB of artifact storage. With no payment method, "usage is blocked once you consume the included compute usage" ([Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)).
- Lane's use, measured on 2026-12-12 from `gh api repos/Nikhilsharma-lab/Lane/actions/runs` since 2026-11-12: 254 runs (177 `Tests` on pull requests, 71 `Tests` on pushes to `main`, 6 `Redis keep-alive`), 43 of them cancelled. Sampled `Tests` runs bill 8–13 minutes each (four parallel jobs, each rounded up to the minute). About 205 completed runs × about 11 minutes is roughly **2,250 minutes in 30 days**, above the free allowance before counting cancelled runs. This is an estimate from a sample, not GitHub's billing figure.
- If Actions is blocked, `Tests` stops (and with it the required checks), and so does `redis-keepalive.yml`, whose job is to stop Upstash archiving production's Redis (AGENTS.md, approved 2026-12-06).
- The e2e job uploads `test-results/` on failure with `retention-days: 7` (`.github/workflows/test.yml`). That counts against the 500 MB artifact storage.

### 3.3 Vercel Hobby and a private repo

- "The Hobby Plan does not support collaboration for private repositories." On Hobby, "the commit author must be the owner of the Hobby team containing the Vercel project". Vercel checks this against the Login Connections ([troubleshoot project collaboration](https://vercel.com/docs/deployments/troubleshoot-project-collaboration)). "Collaboration is free for public repositories."
- Lane's commits since 2026-10-01 all have the author email `hi.nikhilsharma@gmail.com`: 1,178 authored and committed by "Nikhil Sharma", and 156 GitHub web merges authored by "Nikhil" and committed by GitHub. `Co-Authored-By` trailers aren't the author. So today's history should pass, as long as that email is verified on the Vercel account or its GitHub login connection. Vercel's community forum has reports of sole owners being blocked anyway, so do one staging deploy right after the switch.
- Any commit authored by a bot (a GitHub App committing screenshots, option d; Dependabot, which is off today) would be blocked from deploying.
- `vercel.json` sets `git.deploymentEnabled.main: false`. Production is deployed and promoted with the CLI (`docs/operations/better-auth-cutover.md` 3.8, 4.10). Branch pushes still build previews.

### 3.4 Other things that assume public

- **Secret scanning and push protection** are on today (`security_and_analysis`). For public repos, "Secret scanning runs automatically for free". For user-owned repos, it is listed only for Enterprise Cloud with Enterprise Managed Users ([about secret scanning](https://docs.github.com/en/code-security/secret-scanning/introduction/about-secret-scanning)). On a user-owned private repo this protection goes. Lane commits env names next to placeholder values (`.github/workflows/test.yml`), so a pasted real key would no longer be caught.
- **Stars and watchers are erased**, code scanning stops without Code Security, and GitHub Pages is unpublished on Free ([repository visibility](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/managing-repository-settings/setting-repository-visibility)). Lane has 0 stars, 0 watchers and no Pages site, so none of this costs anything today.
- **The Arc Pro licence note** (`docs/licenses/arc-pro.md`) and the Pro notices in `docs/design-system/arc-sources/surfaces-pane-composer-and-app-wide.md` are written for a public repo ("its public repository qualifies"). Going private doesn't conflict with them, but the wording would be out of date.
- **Links to issues** in docs (the cutover log #420 and others) become readable only by collaborators. That's fine for Nikhil, but anyone else reading the docs will get a 404.
- **AI agents read the repo's issues.** Claude and Codex sessions use `gh issue` (`docs/agents/issue-tracker.md`). Reporters' names, emails and text in issues would then be read by those tools. Whether that needs a line in the privacy policy is Nikhil's call (see section 5).

---

## 4. Approvals under AGENTS.md

AGENTS.md: "No new tables, routes, AI calls, or cron jobs without explicit written approval."

| Item | Path (a): issue + private bucket, path only | Path (b): issue + Lane image route |
|---|---|---|
| New table | No | No |
| New route | No. The report is a Server Action called from the popup. Intake's uploads are already Server Actions (`src/app/(app)/intake/attachment-actions.ts`), and Lane has counted route handlers, not actions, as routes (`docs/operations/error-monitoring.md` held back the tunnel *route*). Nikhil should confirm this reading in his approval. | **Yes**: the image route, plus an operator allow-list (a new access rule) |
| AI call / cron | No / No (but see orphans in 2.1) | No / No |
| New provider | GitHub becomes a processor of user data. It's the code host today, but no user data goes there. | Same |
| New secret | A GitHub token (or the App's three values) in two Vercel projects | Same, plus the operator allow-list value |
| Storage | A `bug-reports/` path (or a new bucket) outside "attachment storage" as AGENTS.md describes it | Same |
| GitHub plan | Pro (or paid Actions) once private, for branch protection and minutes (section 3) | Same |
| Privacy policy | Changes (section 5) | Same |
| Other docs | `where-data-lives.md`, the deletion procedure, `triage-labels.md`, `.env.example` | Same |

Rough effort for (a), not counting the popup UI: the action, a pure issue-body builder with tests, the GitHub `fetch` adapter, the visibility check, the Upstash counter and env switch, signed screenshot uploads, and a staging test. About 2 to 4 days. (b) adds the route, the allow-list and their tests.

## 5. Privacy-policy wording (draft for Nikhil, `src/app/privacy/page.tsx`)

The policy was approved on 2026-10-20 (`docs/operations/account-deletion/README.md`) and is effective from 4 December 2026. Changing it means a new effective date and Nikhil's approval. Draft lines:

- **§2 Information we handle**, new item: "**Bug reports:** what you write and any screenshots you add when you use Report a bug, with the page you were on, your workspace's name, your name and email address, your browser and the version of Lane you were using."
- **§5 Who can access**, new paragraph: "Bug reports go to Lane's operator, not to your workspace. Lane files each one as an issue in a private GitHub repository that only Lane's operator can read, and keeps screenshots in Lane's private file storage."
- **§5 providers**, new item: "**GitHub:** stores bug reports as issues in a private repository."
- **§7 Retention**: say how long reports are kept (for example, until the problem is fixed, then deleted), and that account deletion includes them. The period is Nikhil's decision.
- If AI coding tools read issues (3.4), §5 may need to say that Lane's operator uses AI tools to work on reported problems.

## 6. Other destinations (dropped by Nikhil's decision)

These were checked before the scope narrowed and aren't pursued. **Email through Resend** (already used for auth email) needs no new provider. Images go up to 40 MB per email after base64 ([Resend](https://resend.com/docs/dashboard/emails/attachments)), but email shares the Free plan's 100 a day with sign-in codes ([pricing](https://resend.com/pricing)). **A table, the private bucket and an operator page** costs a table and a route. **A separate private repo** works like this path, without the public-repo window. **GlitchTip** has 1,000 events a month and 30-day retention ([pricing](https://glitchtip.com/pricing)), and its support for Sentry feedback attachments isn't documented. **Vercel runtime logs** keep 1 hour of logs on Hobby ([runtime logs](https://vercel.com/docs/logs/runtime)).

## Open checks before a build

1. On staging: whether `labels` survive with the chosen token, and whether an `@mention` inside a fenced code block notifies anyone.
2. That the Vercel account's verified email matches the commit email, with one staging deploy right after the repo goes private.
3. GitHub's actual billed Actions minutes for a month (the billing page), to confirm the 2,250 estimate.
