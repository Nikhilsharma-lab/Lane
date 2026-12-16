# Research: every Guest and Viewer rule in Lane today, and which of #311's decisions still hold (#650)

Question: what does every Guest and Viewer rule in Lane do today, and which of the approved decisions in
[Spec: Guest becomes the one free role, 2 Free Requests, seats from one](https://github.com/Nikhilsharma-lab/Lane/issues/311)
(slices #312 to #317) still hold?
Map: [Wayfinder map: Guest and pricing after beta](https://github.com/Nikhilsharma-lab/Lane/issues/648).
Feeds: [The one free role: what it sees and does, and its name](https://github.com/Nikhilsharma-lab/Lane/issues/651).
Snapshot: `origin/main` at `3ecaa722` (2026-12-16). Findings only. This file recommends nothing; the decisions are Nikhil's.

Sources: the code and migrations at that commit (cited as `file:line`), the bodies and comments of #311 to #317,
and [Spec: How notifications work in Lane](https://github.com/Nikhilsharma-lab/Lane/issues/620) (built in PR #630).

## Short answer

- Four roles exist, as plain strings on Better Auth's `member.role` and `invitation.role` (`text`, no CHECK:
  `src/db/migrations/0055_better_auth.sql:70`, `:82`). Lane's allow-list is `WORKSPACE_ROLES`
  (`src/lib/role-rules.ts:13`); a stored role outside it reads as `null` and grants no access
  (`role-rules.ts:21-22`, `src/lib/auth-guard.ts:18`). There is no `org:*` mapping and no Clerk any more.
- **Guest**: free; files Requests as Guest submissions without a Goal; sees, comments on, edits and deletes only
  their own; gets an Inbox (For your information on their own submissions only) and starts with All activity on.
- **Viewer**: free; reads every Request, Impact (Outcome report, teammates' lists, Quarter notes), the Metrics
  library and Settings minus Members; changes nothing shared; gets an Inbox (For your information only), is never
  subscribed automatically, has a Subscribe button and can be mentioned.
- Notifications (#620) gave both roles an Inbox, Settings → Notifications and email. #311 planned the opposite
  for its one free role: no Inbox, no email, the delivery setting refused on the server.
- Many of #311's mechanics are stale (Clerk mapping, line numbers, the Guest emails), but its product decisions
  (one free role, reads everything, files nothing, 2 Free Requests, seats from one, Ask for a seat) are not
  contradicted by code; they are contradicted by notifications' Guest and Viewer rules and by the data a
  Viewer retirement must migrate.

## 1. Role rules and auth

| Rule | Where |
| --- | --- |
| The role type: `"admin" \| "member" \| "guest" \| "viewer"` | `src/lib/auth-guard.ts:6` |
| The role list, in Settings order, and the allow-list | `src/lib/role-rules.ts:13-18` |
| Unknown stored role grants nothing | `role-rules.ts:21-22`; `src/lib/session.ts:17-18` |
| Paid seats are Admin and Member; Guest and Viewer are free (`isPaidSeat`, `PAID_ROLES`, `FREE_ROLES`) | `role-rules.ts:29-32` |
| `canChangeThings`: Admin or Member | `role-rules.ts:25-27` |
| `canContribute`: everyone but a Viewer | `role-rules.ts:47-50` |
| `canCreateRequests`: everyone but a Viewer; comment says "until #314 changes it here" | `role-rules.ts:52-58` |
| `readsWholeWorkspace`: everyone but a Guest | `role-rules.ts:60-63` |
| Account menu's Members item: Admins and Members only | `role-rules.ts:65-72` |
| Display names Guest, Viewer | `role-rules.ts:75-80` |
| `VIEWER_REFUSAL` copy ("You're a Viewer … Ask an Admin if you need to.") | `auth-guard.ts:13-14` |
| `guardCanChange`: Viewer gets `VIEWER_REFUSAL`, Guest gets the caller's copy | `auth-guard.ts:42-47` |
| `guardCanContribute`: refuses only a Viewer; Guest ownership enforced elsewhere | `auth-guard.ts:49-54` |
| `guardOwnerOrAdmin`: Viewer gets `VIEWER_REFUSAL` | `auth-guard.ts:56-61` |
| Better Auth roles: `guest` and `viewer` exist with no permissions | `src/lib/auth-server-roles.ts:21-30` |
| Better Auth role allow-list (`ROLE_NOT_IN_LANE`) reads `WORKSPACE_ROLES` | `auth-server-roles.ts:36-39`; `src/lib/auth-server-checks.ts:35` |
| Refusal copy "Choose Admin, Member, Guest or Viewer." | `src/lib/auth-error-copy.ts:135`; `src/lib/member-role-rules.ts:91` |
| Legacy enum `workspace_role` (owner, admin, member, guest; no viewer), from the pre-Better Auth schema | `src/db/baseline.sql:275-280`; `0009_guest_role.sql:5` |

## 2. Visibility and changing a Request

| Rule | Where |
| --- | --- |
| See: a Guest sees only Requests they created; everyone else, a Viewer included, sees all | `src/lib/request-access-rules.ts:7-10`; SQL `src/lib/request-access.ts:29`, `:34` |
| Change: Admin, or the Requester (`taken_on_by` else `created_by`); never a Viewer, even on a Request they filed earlier | `request-access-rules.ts:12-17`; SQL `request-access.ts:41-51` |
| Projects: a Guest sees Projects they created or that hold a Request they can see | `src/lib/project-access.ts:10-13` |
| Labels: a Guest sees workspace labels and their Projects' labels only | `src/lib/data/labels.ts:30` |
| Labels: only Admins and Members create them | `src/app/(app)/intake/label-actions.ts:33`; `labels.ts:44` |
| Projects: a Guest may create one (`guardCanContribute`); a Viewer may not | `src/app/(app)/intake/project-actions.ts:88`; sidebar hides New Project for a Viewer, `src/components/shell/sidebar.tsx:97-99` |
| Projects: only Admins and Members delete | `project-actions.ts:33`; `sidebar.tsx:84` |
| List: Guest's list is "My Requests" with the note "Only Requests you submit appear here." | `src/app/(app)/requests-overview.tsx:252`, `:281`; `src/components/shell/sidebar-view.tsx:234` |
| List: a Viewer's rows offer only Copy | `src/components/requests/request-row-actions.tsx:77-78`, `:209` |
| Welcome: a Viewer's empty list only says where Requests will appear | `src/app/(app)/requests-welcome.tsx:23-24` |
| Lifecycle moves (pick up, Done, …): none for a Guest or a Viewer | `src/lib/request-lifecycle.ts:8-10`, `:66-67`; server `src/lib/request-transition.ts:61` |
| Journey actions (Release, close, handover): refused with "Guests can follow this Request but can't change it." / "Viewers can read this Request but can't change it." | `src/lib/request-journey.ts:181-201`; `src/lib/request-journey-access.ts:29`; server `src/lib/request-change-store.ts:77` |
| Follow-up Requests: only an active member, so neither role | `request-journey.ts:203-210` |
| Detail: action slot and pickup block hidden for Guest and Viewer | `src/components/requests/detail-view.tsx:173`, `:204` |
| Detail role passed down from `isGuest` / `readOnly` props | `src/app/(app)/request-detail-workspace.tsx:50-51`; `src/app/(app)/requests-workspace.tsx:47-65`; `src/lib/data/requests.ts:114-115`; `src/components/requests/request-detail-pane.tsx:54-66` |
| Comments: Guest on their own, Viewer none ("Viewers have no comment box") | `src/app/(app)/requests/[id]/actions.ts:133`; `mention-actions.ts:11` |
| Edit, priority, delete, attachments, PRD: `guardCanContribute` plus `canChange`, so a Guest on their own Open Request | `edit-actions.ts:50`; `actions.ts:247`, `:278`; `intake/attachment-actions.ts:184`, `:307`, `:403`; `prd-actions.ts:22`; `prd-reuse-actions.ts:16` |
| Edit: a Guest can't set or change the Goal | `src/app/(app)/requests/[id]/edit-actions.ts:116-117` |
| Reviewers: only Admins and Members can be one (`workspaceRoster` reads `PAID_ROLES`) | `src/lib/workspace-roster.ts:11-21` |
| Reviewers: only Admins and Members add them or answer | `reviewer-actions.ts:264`, `:289`; `src/lib/request-reviewers.ts:170`; `intake-save-helpers.ts:76` ("Guests can't add reviewers.") |
| Same problem links: a Guest sees none; a Viewer reads them; only Admins and Members link | `src/app/(app)/requests/[id]/same-problem-actions.ts:19-23`, `:40`, `:54`, `:70`, `:77` |
| Saved views: every role, Viewers and Guests included | `src/app/(app)/saved-view-actions.ts:20`; `0052_saved_views.sql:5`; `requests-overview.tsx:246` |
| Read API routes use the same loaders, so a Guest reads only their own | `src/app/api/requests/[id]/route.ts:7`; `src/app/api/requests/done/route.ts:9` |

## 3. Filing and taking on (Guest submissions, #212)

| Rule | Where |
| --- | --- |
| A Guest files without a Goal; it is saved as `guest_submission` | `src/app/(app)/intake/actions.ts:150-151`, `:269-273`, `:368-369`; `src/lib/data/workspace-frame.ts:54` |
| A Guest's filing skips the billing check (it isn't a new Request until taken on) | `intake/actions.ts:114-116`, `:378` |
| Filing a Guest submission notifies every Admin (`guest_submitted`) | `intake/actions.ts:401-407`; `src/lib/notify.ts:43-47` |
| Pure rules: state, "Waiting to be taken on", pickup refusals `take_on_first` and `set_the_goal`, the detail notice copy | `src/lib/guest-submission.ts:9-91` |
| Notice copy to the Guest includes "you'll get an email when they do" and "You can still follow it and comment." | `guest-submission.ts:70`, `:81` |
| Pickup is refused until taken on and a Goal is set | `src/lib/request-pickup.ts:25-32`; `guest-submission.ts:39-48` |
| "Waiting to be taken on" badge and the `waiting` list view | `src/lib/request-overview.ts:62`, `:204-208`; `src/components/requests/list-empty-state.ts:29`; `src/lib/data/requests.ts:81`, `:143-144` |
| Take on: Admin or Member, once, not the Guest; counts as a new Request under billing; subscribes the taker; notifies the Guest (`taken_on`) | `src/app/(app)/requests/[id]/take-on-actions.ts:16-50` |
| DB: columns, CHECKs, waiting index, immutability trigger | `src/db/migrations/0045_guest_submissions.sql:15-37` |
| DB: Free Request counted at take-on, not at filing | `0046_free_requests.sql:5`, `:70-77` |
| DB (new since #311): the filer trigger subscribes with reason `guest_submitted`; the backfill reads `guest_submission` | `0062_request_subscriptions.sql:29-31`, `:62-69`, `:80` |
| DB (new since #311): notification kinds `taken_on`, `guest_submitted` | `0063_new_inbox_kinds.sql:16` |
| Intake form's Guest branch (no Goal, note in its place) | `src/app/(app)/intake/intake-form.tsx:94-96`; `intake-form-compose.tsx:306`, `:331`; `src/components/requests/new-request-provider.tsx:87-89` |
| New Request entry points: hidden for a Viewer (`canCreateRequests`) | `intake/page.tsx:19`; `workspace-frame.ts:52`; `src/components/shell/workspace-frame.tsx:41`; `sidebar-view.tsx:335`; `command-palette-entries.ts:168` |

## 4. Inbox

| Rule | Where |
| --- | --- |
| Needs you: Admins and Members only (`getsNeedsYou` = `canChangeThings`) | `src/lib/inbox-read-model.ts:13-14`, `:130`; `src/lib/data/inbox.ts:32`; `src/app/(app)/inbox/page.tsx:33` |
| Needs-you items are computed from Request state, never stored; four kinds only | `inbox-read-model.ts:6-11`, `:94` |
| For your information: a Guest sees only items about their own submissions; a Viewer sees everything addressed to them | `inbox-read-model.ts:132-136`; `src/lib/data/notifications.ts:26-28` |
| Inbox page exists for all four roles; Settings → Notifications linked for all four | `inbox/page.tsx:44-45`; `src/components/inbox/inbox-empty.tsx:9`, `:18`; `inbox-view.tsx:27`, `:36` |
| First run: Guests and Viewers get "only updates" | `src/components/first-run/first-run-slot.tsx:46`; `first-run-guide-view.tsx:34` |

## 5. Notifications (spec #620, PR #630)

| Rule | Where |
| --- | --- |
| Viewers are never subscribed by an action; a Guest only on their own submission | `0062_request_subscriptions.sql:7`, `:39-42`; `src/lib/request-subscriptions.ts:19` |
| Subscribers who receive items: Admins, Members, Viewers, and a Guest on their own submission | `0062:50-58`; `request-subscriptions.ts:20-21`, `:61-62` |
| Subscribe / Unsubscribe by choice, every role, Viewers included | `request-subscriptions.ts:118-132`; `src/app/(app)/requests/[id]/subscription-actions.ts:14-24`; `src/components/requests/subscribe-button.tsx:11`; shown in `detail-conversation.tsx:70` |
| Mentions: the @ picker and the server keep only people who can see the Request (Viewers anywhere, a Guest on their own) | `request-subscriptions.ts:64-111`; `requests/[id]/actions.ts:141-171`; `mention-actions.ts:11-20` |
| A mention never subscribes a Viewer (the function refuses Viewers) | `0062:39-44`; `actions.ts:171` |
| Mentions leave Lane for everyone; Needs you only for Admins and Members; All activity adds the rest | `src/lib/notification-due-items.ts:20-23`, `:63-66`, `:105-110` |
| All activity default: on for Guests, off for everyone else | `src/lib/delivery-preference-rules.ts:17-18`; `src/lib/delivery-preferences.ts:65`, `:137-153`; `0064_notification_settings.sql:4` |
| Settings → Notifications: every role (no role flag); the action uses `guardActiveMember` | `src/components/settings/settings-catalog.ts:55-61`; `src/app/(app)/settings/profile/notification-actions.ts:16-25` |
| All activity hint for Viewer and Guest: "Only comments that mention you." | `src/components/settings/notification-settings-form.tsx:69-73` |
| Guest-specific digest and Inbox copy | `src/lib/email-digest-subject.ts:26`, `:49-53`; `src/lib/notification-copy.ts:77-80` |
| The Guest's two fixed emails (`deliverGuestEmail`) are retired; taken on and Closed reach the Guest through the digest under their own settings | #620 line "Guests' two fixed emails retire"; `take-on-actions.ts:10-15`; `outcome-actions.ts:30` |

## 6. Impact, Outcome report, Quarter notes, Metrics

| Rule | Where |
| --- | --- |
| A Viewer reads exactly what a Member reads; a Guest is narrowed to their own Requests | `src/lib/impact-read-model.ts:34-35`; `impact-read-model-entries.ts:78`; `src/lib/data/impact.ts:27` |
| Outcome report: none for a Guest | `impact-read-model.ts:214`; `impact-read-model-outcome-report.ts:237-245` |
| Teammates' lists and the Showing picker (per person): none for a Guest; a Viewer sees them | `impact-read-model.ts:249-270` |
| Quarter notes: none for a Guest; only Admins write | `data/impact.ts:70-74`; `src/app/(app)/impact/quarter-note-actions.ts:38`; `impact/page.tsx:39` |
| Iterations and metric-definition uses: none for a Guest | `data/impact.ts:150-171`; `impact-read-model-iterations.ts:80`; `impact-read-model-definition-uses.ts:61-69` |
| Someone who can't file (today a Viewer) opens Impact on the Outcome report; empty My work offers "Choose someone in Showing" | `src/components/impact/impact-href.ts:51-52`; `impact/page.tsx:27`; `impact-screen.tsx:88-89` |
| Settings → Metrics: a Guest is sent home; a Viewer reads, can't edit | `src/app/(app)/settings/metrics/(library)/page.tsx:37-42`; `metrics/[id]/page.tsx:35`, `:53`, `:69`; `metrics/[id]/layout.tsx:23`; `metrics/actions.ts:54-104` |
| Metric popup in Intake: a Guest can't open the library; Guests and Viewers add no Standard metrics | `src/app/(app)/intake/metric-actions.ts:34`, `:46-48`, `:65`, `:99`, `:115` |

## 7. Search and the command palette

| Rule | Where |
| --- | --- |
| Search runs under `seeable(auth)`: a Guest finds only their own; a Viewer finds everything | `src/lib/data/search.ts:119`, `:228` |
| Palette: a Guest's "All" view reads "My Requests"; Undo and moves hidden for Guest and Viewer; priority hidden for a Viewer; New Request by `canCreateRequests` | `src/components/shell/command-palette-entries.ts:74-109`, `:139`, `:168` |

## 8. Settings, Members, invitations, first run

| Rule | Where |
| --- | --- |
| Members section: `membersOnly` and `changersOnly`, so neither Guest nor Viewer | `settings-catalog.ts:6`, `:173-183`, `:303-311` |
| `/settings/members`: a Guest goes home; a Viewer goes to Profile's members section | `src/app/(app)/settings/members/page.tsx:19-21` |
| Metrics and Integrations: hidden from Guests only (`membersOnly`) | `settings-catalog.ts:185-190`, `:283-290` |
| Fiscal year and other "soon" workspace rows: hidden from Guests | `settings-catalog.ts:398-410` |
| Billing and Slack: Admins only | `settings-catalog.ts:231-237`; `settings/profile/billing-actions.ts:25`, `:57`; `slack-actions.ts:17`, `:30` |
| Role descriptions shown when inviting: Guest "Files Requests and sees and comments on only their own." Viewer "Reads everything a Member reads, including Impact, and changes nothing." | `src/lib/member-role-rules.ts:24-30` |
| "What each role can do" guide, computed from the role rules | `member-role-rules.ts:75-89` |
| Admins invite and change roles among all four | `src/app/(app)/settings/members/actions.ts:26`, `:77`, `:111` |
| First-run invite form offers Member and Viewer (not Guest) | `src/components/first-run/first-run-invite-form.tsx:16-27`, `:38` |
| Invitation email: "on Lane as a Guest" / "as a Viewer" | `src/lib/auth-email.ts:48-53`, `:83` |
| Invitation page names the role | `src/components/auth/better-auth/invitation-view.tsx:78` |
| Personal state is open to every role (first-run progress, saved views, notification settings) | `src/app/(app)/first-run-actions.ts:10`; `saved-view-actions.ts:20`; `notification-actions.ts:16` |

## 9. Billing and Free Requests

| Rule | Where |
| --- | --- |
| `FREE_REQUESTS = 4`, shared per company domain or personal address | `src/lib/free-request-rules.ts:1-12` |
| Paying blocks creating a Request and taking on a Guest submission | `free-request-rules.ts:47-48`, `:75-104`; `src/lib/feature-switches.ts:92-97`; `src/lib/billing.ts:75` |
| Billing's line mentions Guest take-on while `canCreateRequests("guest")` | `free-request-rules.ts:84-93` |
| `PAID_SEAT_MINIMUM = 3`; `paidSeats()` | `src/lib/billing-plan-rules.ts:45-48` |
| Seats are counted from the paid-seat roster | `src/lib/billing-seats.ts:29-31`, `:67`; `workspace-roster.ts:21` |
| DB CHECK `billed_seats >= 3` | `src/db/schema/billing.ts:52`; `0048_billing_seats.sql:2` |
| Hardcoded "at least 3" and "making them a Viewer" | `member-role-rules.ts:38-39` |
| "Guests and Viewers are free" copy | `src/components/settings/billing-plan-card.tsx:139`; `billing-account-card.tsx:36`; `member-role-rules.ts:66-72`; `settings/profile/billing-account.tsx:12` |

## 10. The Terms page

`src/app/terms/page.tsx:52-66`: "may have Members, Guests and Viewers"; "Guests can submit Requests, and see and
comment on only their own."; "Viewers see the workspace's Requests, and cannot change anything."

## 11. Docs that state these rules

- `GLOSSARY.md` "Workspace roles" (four roles; "Nothing ever needs a Viewer"), "Free Requests" ("first four", `:49`).
- `AGENTS.md:26` (Guest enforcement paragraph) and its Working rules ("Roles: admin | member | guest | viewer").
- `PRODUCT.md:52-55` (already lists Viewer).
- `docs/requirements/thesis-and-access.md:68-83`, which is stale against shipped notifications: it says a Guest
  gets "exactly two emails … by Email whatever their delivery choice" and "Viewers get … no emails".
- `docs/product-vision-spec.md:40-41` ("Free Viewers are how the Outcome report reaches the whole company").
- The analytics ban now sits in `docs/requirements/scope-and-authority.md:141`; `REQUIREMENTS.md` is a 40-line index.

## 12. Each slice of #311, today

### [Guest and pricing: rewrite Lane's docs to the new roles, numbers and roadmap](https://github.com/Nikhilsharma-lab/Lane/issues/312)

- Still holds as intent: docs must agree with the code once the role changes.
- Changed: the Glossary's Free Requests line is at `GLOSSARY.md:49`, not `:44`. `PRODUCT.md:52-54` no longer
  predates Viewer. `REQUIREMENTS.md:275` doesn't exist: the analytics ban moved to
  `docs/requirements/scope-and-authority.md:141`. The Guest wording must now also cover notifications (Inbox,
  digest, All activity), which #312 doesn't mention. The map retires "pilot" for "beta" in the same docs slice.
- Named things gone: `LANE_CUSTOM_ROLES` (no longer in code or docs; Better Auth serves all four roles in every
  workspace, `AGENTS.md:26`). The "Live graphs and funnels" and analytics-ban items are outside this map's
  destination, which covers the role and pricing only.

### [Guest and pricing: 2 Free Requests and paid seats from one](https://github.com/Nikhilsharma-lab/Lane/issues/313)

- Still holds as mechanics: the constants are where it says (`free-request-rules.ts:12`,
  `billing-plan-rules.ts:46`), the CHECK still needs a migration, the marketing site's price-drift gate still
  reads the constants.
- Changed: the map has decided 4 Free Requests stay after beta and the seat model is open (Decisions so far), so
  the numbers 2 and 1 are no longer decided. The CHECK is at `schema/billing.ts:52`, not `:47`.
  `billing-plan-card.tsx:103`'s "at least 3" is gone (the card reads `PAID_SEAT_MINIMUM`, `:139`);
  `member-role-rules.ts:38-39` still hardcodes "at least 3" and names Viewer. The map adds a beta rule #313 lacks:
  Requests filed during beta don't use up Free Requests.

### [Guest and pricing: Guest reads everything and changes nothing](https://github.com/Nikhilsharma-lab/Lane/issues/314)

- Still holds: every file it names exists (`request-access-rules.ts`, `request-access.ts`, `auth-guard.ts`,
  `impact-read-model.ts`, `project-access.ts`, `inbox-read-model.ts`, `inbox-delivery.ts`,
  `command-palette-entries.ts`, `workspace-roster.ts`). Today's Viewer access matches its list (every Request,
  Impact, Outcome report, Quarter notes, Metrics read only, search, Settings minus Members, which goes to
  Profile). Guests and Viewers already never appear as Reviewers or assignees (`workspace-roster.ts:11-21`).
- Changed by Better Auth: "`role-rules.ts` reads both `org:guest` and `org:viewer` as `"guest"`" has no target.
  Roles are stored as `guest` / `viewer` strings on `member` and `invitation`; collapsing them means a data
  migration of those rows (or a mapping in `laneRole`), and Better Auth's role list (`auth-server-roles.ts:21-30`)
  and allow-list change with `WORKSPACE_ROLES`.
- Changed by notifications: "The Inbox is hidden for Guests … the server refuses [the delivery setting]" and
  "a Guest gets no email" contradict #620 stories 27, 47, 58, 89 and 91-93 as built: every role has an Inbox,
  Settings → Notifications and mentions; Guests default to All activity on; Viewers have Subscribe. "The two
  Guest emails" no longer exist as such; they are ordinary `taken_on` / `request_closed` items.
- Changed by the 2026-11-09 hand-offs: the Impact entry for someone who can't file is built
  (`impact-href.ts:51-52`), and New Request entry points already share `canCreateRequests`.
- Changed by the withdrawal of "support, not surveillance" (`1e8ed11c`): the free reader would inherit the
  Viewer's teammates' lists in Impact (`impact-read-model.ts:249-270`), per-person views that are no longer
  thesis-refused but still need their own approval.

### [Guest and pricing: retire the Viewer role](https://github.com/Nikhilsharma-lab/Lane/issues/315)

- Still holds: `role === "viewer"` branches exist and are listed above; Settings → Members, the first-run form and
  Terms all name Viewer.
- Changed: notifications added Viewer branches #315 couldn't know: `0062_request_subscriptions.sql:42`, `:57`,
  `request-subscriptions.ts:19-21`, `:62`, `:118-122`, `notification-settings-form.tsx:71`,
  `subscription-actions.ts:14-15`, `mention-actions.ts:11-12`, `inbox-empty.tsx:9-18`. The first two are SQL
  functions, so removing Viewer there is a migration. The invite email (`auth-email.ts:53`) and the error copy
  (`auth-error-copy.ts:135`) also name Viewer.
- Named things that moved: the first-run roles live in `first-run-invite-form.tsx:16-27`, not
  `first-run-slot.tsx:32-33`, and the form offers Member and Viewer (not Guest). The Terms role list is at
  `terms/page.tsx:52-66`, not `:21`.

### [Guest and pricing: wind down Guest submissions](https://github.com/Nikhilsharma-lab/Lane/issues/316)

- Still holds: 0045's columns, CHECKs, index and trigger and 0046's take-on count trigger are as described; the
  take-on action, badge, `waiting` view, notice copy and goal-skipping intake path all exist. The Build 6 rule
  stands: `guestPickupRefusal` (`guest-submission.ts:39-48`) is the only thing stopping a goalless taken-on
  submission from being picked up.
- Changed by notifications: `guest_submission` is now also read by the `subscribe_filer` trigger
  (`0062:62-69`); `guest_submitted` is a value of two Postgres enums (`subscription_reason`, `0062:29-31`;
  `notification_type`, `0063:16`) and of `FOR_YOUR_INFORMATION_KINDS` (`inbox-read-model.ts:40-41`), the digest
  subjects (`email-digest-subject.ts:49-53`) and the Inbox copy (`notification-copy.ts:77-80`). Postgres can't
  drop an enum value in place, so existing `guest_submitted` / `taken_on` notification rows need a decision too.
- Changed by the map: "Closed without a result, reason 'Guest filing has ended'" is #311's choice, not yet the
  map's; the map hasn't decided what happens to waiting submissions.

### [Guest and pricing: Ask for a seat](https://github.com/Nikhilsharma-lab/Lane/issues/317)

- Still holds: nothing is built (no "Ask for a seat" anywhere in `src/`); it still needs a table or route and
  Nikhil's written approval.
- Changed: "The Guest … has no Inbox, so it shows as a notice" no longer matches: every role has an Inbox. "A
  Needs-you item in every Admin's Inbox" collides with how Needs you works: it is computed from Request state,
  never stored, with four Request-bound kinds (`inbox-read-model.ts:6-11`, `:94`), and the digest sends Needs
  you through `loadNeedsYou` (`notification-due-items.ts:7`, `:18`). A seat request is about a person, not a
  Request. The closest shipped pattern is the stored `guest_submitted` For-your-information item to every Admin
  (`intake/actions.ts:401-407`).

## 13. Conflicts between #311's plan and shipped code

1. **Inbox and email.** #311 story 6 and #314: the free role gets no Inbox and no email, and the server refuses
   the delivery setting. Shipped: Guests and Viewers have an Inbox, Settings → Notifications, the digest and
   Slack DM; Guests default to All activity on (`delivery-preference-rules.ts:18`).
2. **Subscribing.** #311 has no subscriber model. Shipped: Viewers subscribe only by choice and have a Subscribe
   button; Guests are auto-subscribed on their own submissions. Merging the roles means picking one rule.
3. **Mentions.** #311 story 5 says the free role is never asked anything ("nothing in Lane ever needs me").
   Shipped: Viewers and Guests can be mentioned and mentions always leave Lane (`notification-due-items.ts:20`).
4. **All activity default.** Guests on, Viewers off (`delivery-preference-rules.ts:18`). One role can have one
   default; existing Guests' rows with no saved value would flip if the default changes.
5. **The `org:*` mapping.** #314 maps Clerk roles. Shipped: Better Auth stores `guest` / `viewer` strings, and an
   unknown string locks the person out (`role-rules.ts:21-22`), so retiring a role needs a data migration of
   `member.role` and pending `invitation.role`.
6. **SQL functions name roles.** `subscribe_to_request` and `request_subscribers` (`0062:42`, `:57`) hard-code
   `'admin', 'member', 'viewer'` and the Guest-on-own-Request rule. A role change rewrites them.
7. **Guest submissions are wired into notifications.** The `subscribe_filer` trigger, two enum values and the
   digest and Inbox copy all depend on `guest_submission`; #316 lists only 0045 and 0046.
8. **Ask for a seat versus Needs you.** Needs you is derived from Request state; a seat request is not.
9. **Pricing numbers.** #313's 2 Free Requests and 1-seat minimum versus the map's "4 Free Requests stay" and an
   open seat model.
10. **First-run invite form.** It offers Member and Viewer; #315 assumes it offers Guest after the change and
    cites the wrong file.
11. **Docs.** `docs/requirements/thesis-and-access.md:68-83` still describes the pre-#620 Guest emails and
    "Viewers get no emails", so it disagrees with the code already, before any role change.

## 14. Open questions for [The one free role: what it sees and does, and its name](https://github.com/Nikhilsharma-lab/Lane/issues/651)

1. **Name:** Guest, Viewer or a new word (`GLOSSARY.md` locks the vocabulary; Viewer's _Avoid_ list includes
   "view-only member", "observer", "read-only member", "stakeholder").
2. **What it reads:** every Request at every stage with comments; Impact's Outcome report, Quarter notes and
   teammates' lists (per person, no longer thesis-refused); Same problem links; the Metrics library; search.
3. **Settings it sees:** Profile, Notifications, Metrics (read), Members (Viewers now go to Profile's members
   section), Integrations and the "soon" rows.
4. **Comments:** none (today's Viewer) or some (today's Guest, on their own).
5. **Reviews:** can it be asked to review? Today only paid seats can (`workspace-roster.ts:11-21`).
6. **Inbox:** yes or no; and if yes, For your information only (today both roles).
7. **Subscribing:** auto-subscribed on anything, or Subscribe only (today's Viewer rule).
8. **Mentions:** can it be mentioned, and does a mention reach it outside Lane.
9. **All activity default:** on (today's Guest) or off (today's Viewer).
10. **Personal changes:** saved views, Subscribe, notification settings and first-run state are open to every role
    today; do they stay open.
11. **Projects:** today a Guest can create a Project and a Viewer can't.
12. **Existing people:** what today's Guests and Viewers become, and how their stored roles, pending invitations,
    subscriptions and notification settings move.
13. **Existing Guest submissions:** waiting ones (Closed without a result, or something else) and taken-on ones;
    keep a "goal required" refusal for goalless taken-on ones (#316's Build 6 note).
14. **Asking for work:** how someone in the free role asks for a seat or for work to be filed (Ask for a seat, its
    Admin item and the answer), now that the role has an Inbox.
15. **Copy that changes with it:** the refusal message (`VIEWER_REFUSAL`), the Terms page, the invite email,
    the role guide, billing's "free roles" line and the first-run form's options.
