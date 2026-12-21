# Bug reports: the private repo, the token and its rotation

Bug reports (spec #631; decisions #595, #599, #606; built in #637 to #640, switched on in #641) file as issues in the
private GitHub repo [`Nikhilsharma-lab/lane-bug-reports`](https://github.com/Nikhilsharma-lab/lane-bug-reports). The
behaviour is in `docs/requirements/current-scope.md` ("Talking to Lane"); this page is how it is set up and kept
working.

## What exists

| Piece           | Where                                                                                                                     |
| --------------- | ------------------------------------------------------------------------------------------------------------------------- |
| The repo        | `Nikhilsharma-lab/lane-bug-reports`, private, issues on. Created 2026-12-15 with `gh repo create --private` (#637).       |
| Its labels      | `bug-report` and `staging`, defined in `docs/agents/triage-labels.md`. Created the same day with `gh label create`.       |
| The switch      | `LANE_BUG_REPORTS` (`src/lib/feature-switches.ts`), off by default. Reports run only when it is `1` and the token is set. |
| The token       | `LANE_GITHUB_ISSUES_TOKEN`, a Vercel Secret on Lane (Production) and Lane Staging (Production and Preview).               |
| The flood limit | 5 an hour per person on Upstash, `lane:ratelimit:bug-report`. It fails open: without Upstash a report sends, logged once. |
| Screenshots     | Up to 3 per report in the private `request-attachments` bucket, `bug-reports/<report-id>/screenshot-<n>.<ext>` (#638).    |
| Local runs      | No token in `.env.local`, so nothing files. The app Playwright starts on a local database files through a stand-in.       |
| Deletion        | `scripts/bug-reports/delete-reports.mts`, run by Nikhil monthly per environment, dry run by default (#640, below).        |
| Auto-close      | On trial: the closing keyword, or the fallback workflow `.github/workflows/close-bug-reports.yml` (#640, below).          |

Lane Staging's reports carry the `staging` label: Lane tells the two apart by Vercel's project name
(`VERCEL_PROJECT_NAME=lane-staging`), because Lane Staging's own production is still `VERCEL_ENV=production`.

## Screenshots

The popup holds a report's images (PNG, JPG or WebP, 10 MB each, three at most) until Send. Prepare signs one upload
per image under the report's folder with `signUpload`; the browser puts each there; File looks for the names
Prepare gave, under the report's own folder, and lists only those Storage's own record (`storedObject`) says are a PNG,
JPEG or WebP of 10 MB at most; nothing the browser says about a file is trusted. Each is in the issue as a link to its preview in Supabase's dashboard
(`…/storage/files/buckets/request-attachments?path=bug-reports/<report-id>&preview=<file>`, on the project
`NEXT_PUBLIC_SUPABASE_URL` names), with the plain storage path under it. The link's form is Studio's own
(`useStorageExplorerUrlState.ts`), not a documented one: if it stops opening the preview, the path still finds the
file. A failed upload files nothing; the files that did upload stay as a folder with no issue, which #640's monthly
script removes. On the local Playwright app, storage is a stand-in too (`src/lib/bug-report-storage.ts`): it signs
addresses in Supabase's form that a spec answers with `page.route`, so nothing reaches Lane Staging's storage.

## The token

A fine-grained personal access token, owned by `Nikhilsharma-lab`, for `lane-bug-reports` only, with Issues: write
(and the Metadata: read GitHub adds), expiring after 366 days. No GitHub App (#595 item 2). Issues are filed as
Nikhil. One token serves both projects.

To add it, or to rotate it, Nikhil runs:

```sh
scripts/bug-reports/add-github-token.sh
```

It prints and opens GitHub's pre-filled token page (`name`, `target_name`, `expires_in=366`, `issues=write`). On that
page, choose Repository access → Only select repositories → `lane-bug-reports`, then Generate token. The script reads
the token without showing it, checks it can see the repo, adds it to both projects with `vercel env add --sensitive
--force`, and prints the date to rotate by. `--check` prints the link and the commands and changes nothing. It never
sets `LANE_BUG_REPORTS`.

A change to an env var reaches a deployment only when it is next built, so after a rotation redeploy each project (or
wait for the next deploy) and send one report on Lane Staging.

## Rotation

| Token                      | Added to                                                          | Expires                | Rotate by                                                                     | By     |
| -------------------------- | ----------------------------------------------------------------- | ---------------------- | ----------------------------------------------------------------------------- | ------ |
| `LANE_GITHUB_ISSUES_TOKEN` | 2026-12-15: Lane (Production), Lane Staging (Production, Preview) | about 16 December 2027 | 1 December 2027 ([#646](https://github.com/Nikhilsharma-lab/Lane/issues/646)) | Nikhil |

Write the dates here each time the script runs, in the same PR or a follow-up. An expired token is not an outage of Lane:
each report fails with "Couldn’t send your report. Try again, or email uselaneapp@gmail.com.", and the server logs
`[bug-report] Filing failed (github_401)`. Rotate about two weeks early: generate a new token, run the script, redeploy,
send a test report from Lane Staging, then delete the old token on GitHub.

## Closing a report with its fix

How a report becomes Lane work, and the rule for which mechanism stays, are in `docs/agents/triage-labels.md`. The
fallback workflow is on `feat/631-requests-redesign-bug-reports` until Nikhil's test decides it. GitHub runs an
`issues` workflow from `main` only, so the workflow can be tried only once it is there.

### The keyword test (Nikhil, on Lane Staging)

1. With reports on for Lane Staging, send a report there saying "Closing keyword test". Note its number `n` in
   `lane-bug-reports` (it carries `staging`).
2. From `main`, open a one-line Lane pull request (the result row below, as "pending") whose description has the line
   `Fixes Nikhilsharma-lab/lane-bug-reports#n`, and no `Fixes #…` for a Lane issue. Before merging, note whether the
   pull request's Development box lists the report.
3. Merge it into `main`, wait a minute, then run `gh issue view n --repo Nikhilsharma-lab/lane-bug-reports`.
4. Closed: the keyword works. Open: it doesn't. Write the row below, then follow `triage-labels.md`.

| Tested  | Pull request | Report             | Development box listed it | Report closed on merge |
| ------- | ------------ | ------------------ | ------------------------- | ---------------------- |
| pending | this one     | lane-bug-reports#6 | pending                   | pending                |

### The fallback workflow's token and test (only if the keyword failed)

Until this secret is set, each run skips its steps and passes, so merging the workflow changes nothing. The workflow's
secret is `LANE_BUG_REPORTS_CLOSE_TOKEN`, a Lane repository secret (Actions). Its value is a
fine-grained personal access token Nikhil creates, named "Lane: close fixed Bug reports", owned by
`Nikhilsharma-lab`, with Repository access: only `lane-bug-reports`, and Issues: read and write (GitHub adds Metadata:
read), expiring after 366 days. It is a second token, not `LANE_GITHUB_ISSUES_TOKEN`, so the app and the workflow
never hold each other's. Rotate it as that one is rotated and write its dates in the rotation table. Once the workflow
is on `main`:

1. Generate it from GitHub's pre-filled page,
   `https://github.com/settings/personal-access-tokens/new?name=Lane%3A+close+fixed+Bug+reports&target_name=Nikhilsharma-lab&expires_in=366&issues=write`:
   choose Only select repositories → `lane-bug-reports`, then Generate token.
2. Run `gh secret set LANE_BUG_REPORTS_CLOSE_TOKEN --repo Nikhilsharma-lab/Lane` and paste it.
3. Send two reports from Lane Staging, `a` and `b`. As Nikhil, open a Lane issue whose description has
   `Bug report: Nikhilsharma-lab/lane-bug-reports#a`, and close it. The "Close fixed Bug reports" run says it closed
   `a`, and `gh issue view a --repo Nikhilsharma-lab/lane-bug-reports` shows it closed.
4. From another GitHub account (any; Lane is public), open a Lane issue linking `#b` and close it. The run says nothing
   was closed, and `b` stays open.
5. Optional: a Lane pull request into `main` saying `Fixes #<a Lane issue of yours that links a report>` closes that
   report when it merges.

## Deleting reports

The privacy policy promises that a report and its screenshots go within 90 days of its problem being closed, and with
the reporter's account. `scripts/bug-reports/delete-reports.mts` does both; nothing runs it on a schedule.

- **Monthly, per environment:** reports closed more than 60 days ago, issue and `bug-reports/<report-id>/` folder, and
  any folder no report names whose newest file is more than a day old. A run deletes only its own environment's
  reports, because each folder is in that environment's bucket.
- **Account deletion:** `--email <address>` instead takes every report filed with that address, open or closed, of
  any age (`docs/operations/account-deletion/delete-a-person.md` 3.6).
- **How:** Nikhil's own `gh` login lists and deletes the issues (he owns the repo); an env file on his machine with the
  project's `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SECRET_KEY` reaches the bucket. No Supabase key goes in GitHub.
  The env file's project decides the environment; any other project is refused.
- **Safety:** without `--delete` it is a dry run that lists what it would delete. With it, it lists, then deletes
  only after Nikhil types the environment's name. A folder goes before its issue, so a failure keeps the issue for
  the next run. The age rules are tested in `scripts/bug-reports/deletion.test.ts`.

The run, once a month:

1. Lane Staging: `node scripts/bug-reports/delete-reports.mts --env .env.staging.local`, read the list, then run it
   again with `--delete`.
2. Production: put production's two values in `.env.bug-reports-production.local` (git-ignored, a name Next never
   loads), run the same two commands with `--env .env.bug-reports-production.local`, then delete the file.
3. Write a row in the table below.

Deleting from 60 days (`CLOSED_DAYS` in `scripts/bug-reports/deletion.mts`, Nikhil's call on 2026-12-15) means a
monthly run deletes a report between 60 and about 90 days after it closed, so it always keeps the privacy policy's
"within 90 days". The policy's words are unchanged.

### The staging test of a real run (Nikhil)

GitHub can't back-date a closing, so the test forces the date with `--as-of`, which only Lane Staging accepts.

1. Send two reports from Lane Staging, `c` and `d`, each with a screenshot.
2. `gh issue close c --repo Nikhilsharma-lab/lane-bug-reports`, then
   `gh issue delete d --repo Nikhilsharma-lab/lane-bug-reports --yes` (its folder now has no issue).
3. `node scripts/bug-reports/delete-reports.mts --env .env.staging.local --as-of <a date 61 days on>`: the dry run
   lists `#c` with 1 screenshot and `d`'s folder.
4. The same with `--delete`, typing `staging`. It ends "Deleted 1 of 1 report and 1 of 1 folder." (more, when Lane
   Staging held older test reports).
5. The dry run of step 3 again lists neither, and `gh issue view c --repo Nikhilsharma-lab/lane-bug-reports` can't
   find it.

| Run     | Environment | Reports deleted | Folders deleted | By  |
| ------- | ----------- | --------------- | --------------- | --- |
| not yet |             |                 |                 |     |

## Before switching reports on (#641)

- The privacy policy's Bug report lines (effective 15 December 2026) are live in production.
- On Lane Staging: the labels survive filing, an `@mention` inside the report's code block notifies nobody, and the
  cross-repo closing keyword is tested and its result written above (#640), a real run of the deletion has deleted a
  closed report and a stray folder, and a screenshot's dashboard link opens its preview.
- Screenshots (#638), the Announcement bar (#639) and deletion and auto-close (#640) are in.
