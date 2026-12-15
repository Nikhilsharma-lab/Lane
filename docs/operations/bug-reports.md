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
| Local runs      | No token in `.env.local`, so nothing files. The app Playwright starts on a local database files through a stand-in.       |

Lane Staging's reports carry the `staging` label: Lane tells the two apart by Vercel's project name
(`VERCEL_PROJECT_NAME=lane-staging`), because Lane Staging's own production is still `VERCEL_ENV=production`.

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

| Token generated | Rotate by (366 days) | By     |
| --------------- | -------------------- | ------ |
| not yet         | not yet              | Nikhil |

Write the dates here when the script runs, in the same PR or a follow-up. An expired token is not an outage of Lane:
each report fails with "Couldn’t send your report. Try again, or email uselaneapp@gmail.com.", and the server logs
`[bug-report] Filing failed (github_401)`. Rotate about two weeks early: generate a new token, run the script, redeploy,
send a test report from Lane Staging, then delete the old token on GitHub.

## Before switching reports on (#641)

- The privacy policy's Bug report lines (effective 15 December 2026) are live in production.
- On Lane Staging: the labels survive filing, an `@mention` inside the report's code block notifies nobody, and the
  cross-repo closing keyword is tested (#640).
- Screenshots (#638), the Announcement bar (#639) and deletion and auto-close (#640) are in.
