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
- **Request page in the Inbox layout (#598, spec #631, approved 2026-12-14; built in #635):** a sticky bar holds
  Back to Requests, the stepper ("29 of 32", J/K, previous or next disabled at the ends), the one next action
  (Pick up, then Mark Done, then Record release, then Close Request; no single-key shortcut) and the side panel
  toggle (]), with Copy link, Copy code, More actions, and Edit and Delete for the Requester or an Admin while Open.
  Opened from a link or after a reload, the stepper steps through the list's default order (the Requests the reader
  may see, grouped by status, newest first). A blocked Pick up is greyed, with the "Can’t pick up yet" Alert under
  the title (#591). A person who can't take the step sees whose step it is ("Waiting on ‹name› to ‹step›"), a Guest
  sees what the Request is waiting for, and a Viewer sees a read-only line, with no actions and no comment box. Once
  the title scrolls away, the bar shows it. One reading column follows: the title, the state line with a
  "Conversation (n)" jump, the Alert, Problem, Goal, the rest of today's record, the PRD, Journey and Activity,
  Iterations of this problem, Files, then the Conversation. The side panel holds the Requester's card (avatar, name,
  profile label; no email; the submitting Guest, badged, until a Member takes it on; "Former member" once they've
  left), the properties (editable as today, read-only for Viewers), the follow-ups or "Follow-up of", and the
  Requester's five most recent other Requests the reader may see. It docks at a window of 1080px or more and opens in
  Lane's popup below that; on the list it docks only where the window also fits the list and the preview, and
  otherwise opens in the popup while the preview stays (Nikhil, 2026-12-16). Its fold is remembered per browser and shared with the list. Esc goes back to the list
  after closing any open form. Nothing on today's page is dropped, and no route is added.
- **Requests list in the Triage layout (#597, spec #631, approved 2026-12-14; built in #636):** each row shows the
  Requester's avatar, a top line with their name, LAN-n and the age, the title, and a quiet line with status,
  priority, Project, the follow-up pills, the blocked badge and the assignee. Beside the list, the preview shows the
  focused Request in the Request page's component, with the same side panel beside it: the first Request on arrival
  (or the one the person came back from), and the next one as J/K or ↓/↑ move. A click previews and Enter opens the
  page. The preview's bar carries the stepper (each Request counted once, in the current filters and order, over
  the rows loaded so far), the one next action, Open full page and the panel toggle. Space folds the preview away,
  giving the list the full width with today's one-line rows and columns (the side panel folds with it, and a click
  opens the page); ] folds the side panel alone. Both folds are remembered per browser. Esc clears checked rows and no
  longer closes the preview. With the list's area at 680px or narrower, the list stands alone and opening goes to the
  page; at 440px rows hide secondary labels and the Project. Saved views, filters, Display, nesting, selection, bulk
  actions and the other list keys work as today, and the list summary takes the preview's place while open. The Inbox
  shows the same Request view beside its own list.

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

### Talking to Lane

- **Bug reports (#595, #599, #606, spec #631, approved 2026-12-14; built in #637 to #640, switched on in #641):** a
  Bug report is a message to Lane's operator about Lane itself going wrong (`GLOSSARY.md`). It is never a Request,
  and the reporter's workspace never sees it. Product copy never says "feedback", "ticket" or "issue".
  - **Who:** every active member, in all four roles, through the "Report a bug" row at the foot of the sidebar or the
    Announcement bar's action. Both open Lane's one popup.
  - **What is sent:** "What went wrong?" (required, 1 to 5,000 characters) and up to three optional screenshots (PNG,
    JPG or WebP, 10 MB each), pasted, dropped or picked. Under "Sent with your report" the popup shows what goes with
    it: the page path (no query string or hash), the workspace, the reporter's name and email, the browser and Lane's
    build. The server takes identity, workspace, build and environment from the session and its own environment, and
    the browser from the request's user-agent; only the page path comes from the browser.
  - **Where it goes:** an issue in the private `Nikhilsharma-lab/lane-bug-reports` repo, never Lane's public repo or
    the workspace. Its title is "Bug report: " plus the first line (about 60 characters, `@` and `#` neutralised). Its
    body lists the report ID and the facts above, with the text in a fenced code block. It is labelled `bug-report`,
    plus `staging` from Lane Staging. Screenshots stay in the private `request-attachments` bucket under
    `bug-reports/<report-id>/`, linked from the issue. A report that becomes Lane work is a new `bug` issue in Lane
    without the reporter's name, email or workspace. Local runs file nothing.
  - **After sending:** the popup closes and a toast thanks the reporter, with no report ID and no promised reply. A
    failure keeps the text and screenshots, shows an Alert and turns Send into Try again.
  - **Limits:** 5 reports per person per hour, on a sliding window. The limit fails open: when Upstash is missing or
    down, the report sends and the server logs one line.
  - **The switch:** reports are off until `LANE_BUG_REPORTS` is `1` and `LANE_GITHUB_ISSUES_TOKEN` is set. While off,
    the row and the bar's action are hidden (the bar keeps its beta note) and the server refuses, so a stale page files
    nothing. The privacy policy's lines about reports are live in production before the switch goes on there.
  - **Retention:** a report closes when its Lane fix merges. A script Nikhil runs monthly (no cron job) deletes closed
    reports closed more than 60 days ago with their screenshots (so each goes within 90 days of closing, as the privacy
    policy says), and screenshot folders older than a day with no issue.
    Deleting an account deletes the person's reports and screenshots.
  - No table, route, AI call or cron job is added; the two calls are Server Actions. A reporter's list of past reports
    and a "fixed" email are deferred (`DEFERRED.md`, REPORTER FOLLOW-UP).
