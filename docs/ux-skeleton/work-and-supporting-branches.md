# Screen inventory: work and supporting branches (B3–B4)

Part of `phase-0-ux-skeleton.md` Part B. Its intro and the checks applied to every row stay there.

### B3 — Find, work and discuss Requests

| ID  | Screen / step                   | States to walk through                                                                                                                                                                                                                                                            |
| --- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| W1  | Populated Requests `/`          | One/many Requests; all/Open/In Progress/Done; title search; Project/type including unset filters; combinations; clear filters; no matches; sort; columns; pagination; loading/error; preserved list state and focus after returning from detail. Only the latest 200 are fetched. |
| W2  | Request detail `/requests/[id]` | Loading; Open/unassigned; In Progress/current owner; Done; original versus confirmed problem; Project/type unset or selected; minimal versus long content; retained legacy details/link/files; desktop secondary list versus phone back navigation.                               |
| W3  | Pickup and completion           | Eligible member picks any Open Request; pending; success; another person already picked it up; stale status; network/server failure and refresh/retry. Completion pending/success/failure; moved outside current filter. Guests have no lifecycle actions.                        |
| W4  | Discussion                      | No comments; existing thread; blank/entered comment; length validation; submitting; success; failure retaining text; retry; keyboard submit.                                                                                                                                      |
| W5  | Saved files                     | None; file list; download pending; successful private download; inaccessible/missing file or expired session; error/retry. No post-creation file upload/edit/delete interface currently exists.                                                                                   |
| W6  | Unavailable Request             | Malformed ID, missing Request, wrong workspace or unauthorized access share Request unavailable; offer a safe return to Requests. Do not disclose another workspace's Request.                                                                                                    |

**Rule to review explicitly at W3:** current server behavior allows any non-guest member to mark an
In Progress Request Done. It is not restricted to its current owner. Preserve the existing guard until
Nikhil chooses a different rule; do not silently equate free pickup with ownership of completion.

### B4 — Supporting and returning-user branches

| ID  | Screen / step                                     | States to walk through                                                                                                                                                                                                                                                                    |
| --- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1  | Notifications popover                             | Unread count; loading; empty; populated; read/unread; mark all read; load/action failure; retry; open linked Request; unavailable target; guest visibility. Latest 30 only. Do not promise invite-accepted notifications: a renderer exists but no current application emitter was found. |
| A2  | Members `/settings/members`                       | Loading; member list; invitation dialog; pending invite; resend/revoke; acceptance; role/remove/leave controls according to Clerk permissions; failure; guest redirected away. Run invitation through E2 to first use.                                                                    |
| A3  | Profile `/settings/profile`                       | Current role; changed/unchanged selection; save; pending; success/error; missing profile returns to onboarding; System/Light/Dark browser-local theme; reload and system-theme behavior.                                                                                                  |
| A4  | Returning login `/login`                          | Credentials/configured provider; validation; loading; failure/retry; additional verification; session activation; intended destination; pending organization/reset task; sign-out and return.                                                                                             |
| A5  | Recovery `/forgot-password` and `/reset-password` | Email; sending; code/new password; invalid/expired code; resend cooldown; change email; validation; provider failure; password updated but session activation failed; retry activation; additional security factor; interrupted/mandatory reset; return to workspace.                     |
| A6  | Shared navigation and failures                    | Expanded/collapsed sidebar; phone drawer; workspace/account menus; active location/status links; New Request from different pages; keyboard/escape/focus return; app error and retry; route loading; unknown-route default Next 404.                                                      |
| A7  | Marketing and launch rehearsal                    | Separate marketing homepage: positioning, truthful capabilities, CTA/signup/login destinations, phone navigation and errors. Rehearse new creator, invited teammate, returning user and recovery through a real Request on the intended release environment.                              |

**Settings boundary:** Members and Profile are the only Lane Settings routes. The current embedded Clerk
Members host also exposes a General hash panel; this must be explicitly reviewed against the intended
scope and privileges. Its presence is not authorization to add Lane billing, deletion or settings pages.
