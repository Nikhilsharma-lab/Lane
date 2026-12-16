# Triage labels

| Role            | GitHub label      | Meaning                                                    |
| --------------- | ----------------- | ---------------------------------------------------------- |
| needs-triage    | `needs-triage`    | Maintainer must evaluate the issue                         |
| needs-info      | `needs-info`      | Waiting for missing information                            |
| ready-for-agent | `ready-for-agent` | Specified for agent work within Lane's approval boundaries |
| ready-for-human | `ready-for-human` | Requires human implementation                              |
| wontfix         | `wontfix`         | Will not be actioned                                       |

Use these exact labels when a skill names a triage role. Preserve other descriptive labels such as `bug` and `enhancement`. Reuse existing labels rather than recreating them.

## Bug report labels (`Nikhilsharma-lab/lane-bug-reports`)

Bug reports (#595, #637) file into the private `Nikhilsharma-lab/lane-bug-reports` repo, never into Lane. Lane sets
these two labels itself when it files; they exist only in that repo.

| GitHub label | Meaning                                                                         |
| ------------ | ------------------------------------------------------------------------------- |
| `bug-report` | A Bug report filed from Lane's "Report a bug" popup. Every report has it.       |
| `staging`    | Filed from Lane Staging, so a test report, not a real one. Beside `bug-report`. |

### How a report becomes Lane work

GitHub can't move an issue from a private repo to a public one, so a report that needs a fix becomes a new issue in
Lane (#595 item 9). Nikhil or an agent working under his `gh` login writes it:

1. A new issue in `Nikhilsharma-lab/Lane` with the `bug` label (and a triage label from the table above).
2. The title and description in your own words: what breaks, where, and how to make it happen. Never the reporter's
   name, email or workspace, and never a copy of the report's text or screenshots: Lane's repo is public. Describe a
   screenshot instead of linking it.
3. Its own line linking back: `Bug report: Nikhilsharma-lab/lane-bug-reports#<n>`. A public issue shows only that
   number; only Nikhil can open it.
4. The pull request that fixes it says `Fixes #<Lane issue>` and `Fixes Nikhilsharma-lab/lane-bug-reports#<n>`.

### Closing a report with its fix: keyword or workflow

Story 79: a report closes when its Lane fix merges. GitHub's docs don't say whether a public repo's closing keyword
closes an issue in a private one, so Nikhil tests it on Lane Staging (`docs/operations/bug-reports.md`, "Closing a
report with its fix"), and the result decides:

- **The keyword closes the report.** Step 4 above is the whole mechanism. Delete
  `.github/workflows/close-bug-reports.yml` and `scripts/bug-reports/close-linked-reports.mts` (and its test), and write
  the result here.
- **It doesn't.** The FALLBACK workflow `.github/workflows/close-bug-reports.yml` stays. When a Lane issue closes, it
  closes each report the issue links (step 3), only when Nikhil wrote the links and Nikhil, or a pull request merged
  into `main`, closed the issue. Someone else closing it, or an issue whose description someone else wrote last,
  closes nothing. It needs the repository secret `LANE_BUG_REPORTS_CLOSE_TOKEN`; without it, every run skips quietly.

Until that result is written here, the workflow is on trial, not decided.
