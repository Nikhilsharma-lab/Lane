# Current Requests scope (§10)

Part of `REQUIREMENTS.md`, which lists every part. Its scope rule applies here: only **Approved — current** is build authority.

## 10. Functional requirements for the current Requests scope

### Authentication and onboarding

- Email confirmation returns the person to the correct Lane environment and continuation point.
- Authentication failures expose a recoverable, specific state.
- **Approved 2026-09-24:** sign up → create or join a workspace → choose a PM / Designer / Developer
  functional label → enter Requests. The label remains editable and grants no permissions.
- **Accounts on Better Auth (#333 and #346; increment 5, #383; in production since 2026-12-04):** people sign in with a
  password, an emailed code or Google, on Lane's own forms. Signing up confirms the email with a code, and that
  confirmation signs the person in. A password reset emails a code, signs the person in and signs out their other
  devices. Sessions last 7 days and are refreshed while in use. Settings → Profile has the person's name, password,
  Google connection and their own signed-in devices; the email is read-only there (`DEFERRED.md`).
- After sign-in Lane opens the workspace the person last used, else their oldest remaining one. **Membership
  required:** a session with no workspace cannot access Requests or save Lane's onboarding label, and lands on
  `/onboarding`, which lists the pending invitations for the person's verified email and offers to create a
  workspace. Anyone can create a workspace, with no limit; its creator is its Admin.
- The role step follows a person's first workspace, created or joined. Someone who closes it stays Designer and
  changes it in Settings → Profile. Lane adds no invite step after creating a workspace.
- `/invite/[id]` opens an invitation, signed in or out. Invitation acceptance handles signed-out, wrong-account,
  expired, revoked, accepted, and workspace-limit branches.
- **First run (#195 item 6, #217, 2026-10-25, on the integration branch):** after the onboarding above, the
  workspace's first person (its creator) gets a first-run guide on the Requests list (the empty workspace's
  welcome) and on New Request: one step at a time it explains the problem framing, a goal from the Metrics
  library, Reviewers, the Free Requests left, and Release and Result due (Lane brings them back when the result is
  due), then files a first real Request; a composer opened from the guide explains each part as it goes. An Admin
  can invite teammates from it as Reviewers (Members) or Viewers, through Lane's Members action (this supersedes the
  "no invite step" line above for the first run only). People who join later get a short first run that shows their Inbox. Anyone can
  skip it and find it again under "First-run guide" in the account menu. Progress (steps read, skipped, finished) is
  kept per person per workspace (`first_run_progress`, migration 0050) and the guide reopens at the step the person
  left on: going Back marks that step and the ones after it unread (#276, A220, decided 2026-11-08; no migration).
  No demo workspace or sample data is created.
  A creator who had already filed a Request before this shipped starts with the guide finished.

### Requests and Intake

- A solution-shaped Intake cannot be saved without a confirmed problem reframe.
- Gate timeout and failure preserve the person's input and provide recovery.
- Attachments remain private and workspace-scoped.
- The board provides empty, loading, populated, filtered, and failure states.
- Request detail provides Open, In Progress, Done, loading, forbidden, and not-found states.
- Comments expose empty, posting, posted, and failed states without duplicate feedback.
- **Saved views (#195 item 8, #219, 2026-10-25, on the integration branch):** anyone in the workspace, Viewers and
  Guests included, saves the Requests list's current filters (status view, Project and title filter; the title filter
  joined in Build 4, #270, per #240 decision 11) under a name from the list's page strip ("Save view"). Their views are listed under "Your views" in the
  sidebar; opening one applies its filters through the normal list, so it never shows more than the person may see
  (a Guest's view still shows only their own Requests, and a saved Project must be one they can see). While a view
  is open the list is titled with its name and offers "Save changes to view" once its filters change, "Save as new
  view", "Rename view" and "Delete view". Views are personal (migration 0052, `saved_views`: owner, workspace, name,
  filters): only the owner sees or changes them, names are unique per person ignoring case, and nothing is shared
  or published. Workspace search text, ordering, grouping and columns are not saved. Saving, renaming and deleting
  a view show at once, in the list and in "Your views", and go back with a message if the server refuses (#276).

### Membership and notifications

- Workspace admin/member/guest/viewer permissions are distinct from functional labels.
- Better Auth holds invitations and membership in Lane's Postgres (§2); Lane emails each invitation (#333; increment 5,
  in production since 2026-12-04). An invitation is bound to its email and expires after 7 days; only a signed-in person
  whose verified email matches can accept it. An address with a pending invitation can't be invited again: an Admin
  revokes the pending one, then invites the address again. A workspace holds at most 100 people and 100 pending invitations.
- Lane must recover routing/authorization failures without a second set of invitation tokens or a parallel mailer.
- Older local-invite copy-link behaviour is historical, not a current requirement.
- In-app notifications support the shipped Request loop without a subscriber/watch-all-activity system.
- **Inbox (#195 item 2, #204, 2026-10-25, on the integration branch):** "Inbox" replaces "Notifications" in all copy.
  The bell's popover is replaced by the `/inbox` page: the list on the left and the existing Request preview beside it
  (below 1280px, on phones and on touch screens the Request's page opens instead). One read model (`src/lib/inbox-read-model.ts`) decides what it
  holds. For-your-information items are the stored notifications for picked up, Done, comments, Looks good and invite
  accepted; they clear when read (opening one reads it), and Mark all read clears everything. An item read during a
  visit stays in place, read, until the next visit. Guests see only items about their own submissions. The bell stays
  in the sidebar and leads to the Inbox. Comments notify the people on the Request as before, with no @mentions.
  Review asks, Concerns and resets are not For your information.
- **Needs you (#195 item 2, #205, 2026-10-25, on the integration branch):** the Inbox lists what needs the person
  above For your information, and the bell counts only these ("Inbox, 2 need you"). They are worked out from Request
  state at read time and never stored, so each clears itself and none repeats:
  - a review waiting on you, while the Request is Open and you haven't answered (an edit that resets answers asks again);
  - an open Concern on your Request, while it is Open; it clears when you edit (which resets the answer), the
    Reviewer changes their answer, or the work is picked up;
  - one "Record the release" exactly 3 days after Done (3 days after the latest void if a Release was voided),
    until the Release is recorded or the Request is closed;
  - one Result due from the measurement due date (UTC), until the Request is Closed.
    "Your Request" means you are its current Requester, so a handover moves these items to the new Requester and out
    of the former one's Inbox. Record the release now goes to the Requester, not whoever picked the work up. Only
    Admins and Members get Needs-you items; Guests and Viewers get none. The repeated
    reminders (#127: due soon, weekly overdue, weekly release reminder) are retired with the stored reminder types,
    and the reminder writer that ran when the bell was checked is removed: checking the bell writes nothing
    (migration 0040 deletes the stored reminder rows and refuses those types).
- **Inbox delivery (#195 item 2, #206, 2026-10-25, on the integration branch):** Needs-you items reach people outside
  Lane, one plain-text email per item with one link to the Request, never bundled, each at most once (the delivery
  log, migration 0041, holds each person's item once). A review asked (on a Request, at Intake, carried to a
  follow-up, or asked again by an edit that resets answers) and a Concern raised are sent right after the action; an
  item that has already cleared is never sent. Record the release and Result due are sent by the one daily job
  (`GET /api/inbox/daily`); running it twice sends nothing twice. Each Admin and Member chooses per workspace in
  Settings → Inbox delivery: Email (the default) or Off; Slack DM is offered once Slack is connected (#207). Off holds
  everything except Result due. For-your-information items are never emailed; Guests and Viewers get no Needs-you
  email. The email service is Resend. **Nothing is sent until Nikhil switches it on:** while `LANE_EMAIL_DELIVERY`
  is not `1` the messenger is a recording stand-in and the log records "would send"; while `CRON_SECRET` is unset
  the daily job refuses every call, and its `vercel.json` cron entry is added only in the change that switches
  email on. Items logged as "would send" before the switch are not sent again afterwards.
- **Slack DM (#195 item 2, #207, 2026-10-25, on the integration branch):** an Admin connects Slack once per workspace
  in Settings → Slack, through Slack's standard install flow, and can disconnect it; Members and Guests can't. The
  bot token is stored encrypted (migration 0042, `slack_connections`). While Slack is connected, each Admin and
  Member can choose Slack DM in Settings → Inbox delivery and gets one DM per Needs-you item, with one link to the
  Request; Result due goes by Slack DM to people who chose it. When Slack is disconnected, or Slack can't find the
  person by their Lane email address, those items go by Email; the saved Slack DM choice is kept, so it applies
  again if Slack is reconnected. **Nothing reaches Slack until Nikhil approves the Slack app** (build plan, "The
  Slack app") and sets `LANE_SLACK_DELIVERY`: until then Settings → Slack says Slack isn't available, there is no
  connect button and nobody can choose Slack DM.
