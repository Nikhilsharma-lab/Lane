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

A report that becomes Lane work is written as a new `bug` issue in Lane, without the reporter's name, email or
workspace, linking back to the report (#595 item 9). Never copy a report's body into Lane: Lane's repo is public.
