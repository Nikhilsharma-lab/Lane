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
- **Inbox (#195 item 2, #204, 2026-10-25, on the integration branch):** "Inbox" replaces "Notifications" as the list's name in all copy.
  The bell's popover is replaced by the `/inbox` page: the list on the left and the existing Request preview beside it
  (below 1280px, on phones and on touch screens the Request's page opens instead). One read model (`src/lib/inbox-read-model.ts`) decides what it
  holds. For-your-information items are the stored notifications for picked up, Done, comments, Looks good and invite
  accepted, and the items #622 adds (under Notifications below); they clear when read (opening one reads it), and Mark
  all read clears everything. An item read during a visit stays in place, read, until the next visit. Guests see only
  items about their own submissions. The bell stays in the sidebar and leads to the Inbox. Comments, picked up and Done
  go to the Request's subscribers (#621, under Notifications below). Review asks and resets are not For your
  information, and neither is a Concern for the Requester, whose Concern is Needs you.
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
- **Notifications (Approved — target (#620); decided on #611 to #616, 2026-12-13 to 2026-12-14; built by #621 to
  #628).** A Notification is an email or Slack message that brings Inbox items to you outside Lane. The Inbox always
  gets everything, and nothing here turns it off. Until those tickets ship, the current behaviour stays as #195 built it.
  - **Subscribers (#611; built by #621, on the integration branch, migration 0062).** Each Request has a subscriber
    list (a new table, approved in #611). Comments, picked up and Done go to its subscribers instead of whoever
    created the Request, took it on or is assigned to it; nothing else about those items changes. The Requester (and
    the new one after a handover or take-on), the Guest who submitted it, whoever picks it up, each Reviewer when
    asked, everyone who comments and everyone mentioned are subscribed automatically. Viewers are subscribed only
    when they choose to. Anyone who can see a Request can Subscribe or Unsubscribe on its page and in the list's
    preview pane. Unsubscribing holds against other people's activity and against being mentioned; your own action
    (commenting, picking it up, being asked to review, becoming its Requester) subscribes you again. Losing sight of
    the Request ends the subscription. Nobody can subscribe to a whole workspace. Existing Requests are backfilled
    once with their Requester, Guest submitter, the person who picked them up, member Reviewers and past commenters,
    each only while they can still see the Request and never a Viewer. A mention subscribes someone with no row yet
    (#623).
  - **Mentions (#611; built by #623, on the integration branch, no migration).** In comments only, typing @ opens a
    picker of the people who can see the Request, and never an email address that isn't a member. The comment saves
    a token with the person's id and shows their current name. The server keeps only mentions of people who can see
    the Request; a token for anyone else shows as text and notifies no one. A mention reaches the person as
    "mentioned you" instead of the plain comment item, even if they had unsubscribed, and doesn't subscribe them
    again. Mentioning yourself makes no item.
  - **Events (#612; built by #622 and, for mentions, #623, on the integration branch, migration 0063).**
    Subscribers get For-your-information items for a comment, picked up, Done, Release recorded
    and Closed (or Closed without a result). Looks good goes to the Requester and to whoever asked for the review. A
    Concern stays Needs you for the Requester and is For your information for whoever asked, if that's someone else.
    New items: "X handed this Request to you" for the new Requester, "X took it on" for the Guest submitter, and "A
    Guest submitted a Request" for every Admin while it waits to be taken on. Review asks, Record the release, Result
    due and invite accepted are unchanged. Each person gets at most one item per event (Needs you beats For your
    information, a mention beats a plain comment), one per Request in a bulk change, and never one about their own
    action. Reopen takes back unread Done items. Edits, Reviewer changes, Same problem links, Corrections and
    Follow-up Requests make no item.
  - **Settings → Notifications (#614, #615, #616; built by #624, on the integration branch, migration 0064).** This
    page replaces the Inbox delivery section, under Personal,
    for all four roles. Settings are per person per workspace, and a newly joined workspace starts on the defaults.
    Allow notifications is a switch, on by default; off means Off. Send to (Email or Slack DM) shows only while
    notifications are on and Slack is connected. All activity is a switch, off by default and on for Guests, so
    Guests keep hearing about their own submissions. Each change saves as it is made. Turning notifications back
    on returns to the last channel, and turning either switch on sends only what happens from then on (#624 records
    when each went on; the digest, #626, reads it). Saved Email, Slack DM and Off choices carry over as they are.
  - **What can leave Lane (#615; Off built by #624, the tiers by #626, on the integration branch).** While
    notifications are on, things for you always go: the Needs-you items (to Admins and Members) and mentions (to
    everyone, all four roles). All activity adds the other For-your-information items, but only ones made after it
    went on. Invite accepted never leaves Lane. Off sends nothing about Requests, Result due included, and turning
    notifications back on sends only what happens from then on. Who can see the Request is checked again when each
    item is sent. Sign-in codes, invitations and account emails aren't notifications and ignore these settings.
  - **Email digest (#613; built by #626, on the integration branch, no migration).** One plain-text email lists a
    person's unread items that haven't been sent yet: Needs you first, then the rest, each newest first, at most 20,
    then "And N more in your Inbox". It is due 5 minutes after the oldest Needs-you or mention item, or 30 minutes
    after the oldest other item, whichever is sooner. A comment's or mention's text comes with it, up to 280
    characters. Each item goes in at most one email; items the cap leaves out are never sent later. The footer says
    which workspace and address it's for and links to Settings → Notifications and the unsubscribe page, and the
    email carries the one-click `List-Unsubscribe` headers. The job, `GET /api/inbox/digest`, is protected by
    `CRON_SECRET` (approved in #613) and replaces both the email sent right after an action and the daily job:
    `GET /api/inbox/daily` and its `vercel.json` entry are gone. Nothing schedules the digest job yet; the switch-on
    change (#628) adds its 5-minute schedule after the Vercel Pro upgrade. The email service stays Resend, the
    delivery log (migration 0041) stays, and the email pause still holds every digest. While `LANE_EMAIL_DELIVERY` is
    not `1` the messenger records "would send". The cut-off is `LANE_EMAIL_CUTOFF`, which #628 sets: nothing that was
    an Inbox item before it is ever emailed.
  - **Unsubscribing (#616; built by #625, on the integration branch, no migration).** Every email's footer links to
    a page (`/unsubscribe`) that asks before it turns off notifications from that workspace, signed in or not.
    Opening the link changes nothing. Confirming it, or the mail app's one-click `List-Unsubscribe` (RFC 8058,
    `POST /api/unsubscribe`), sets that workspace to Off, keeps the channel to return to, and leaves the person's
    other workspaces alone. The link's token is signed by the server with no expiry and nothing stored; every email
    digest carries it (#626).
  - **Slack DM (#207, #612; real time built by #627, on the integration branch, no migration).** An Admin connects
    Slack once per workspace in Settings → Slack, through Slack's standard
    install flow, and can disconnect it; nobody else can. The bot token is stored encrypted (migration 0042,
    `slack_connections`). A person who chose Slack DM gets each item that may leave Lane as its own DM right away, at
    the same tiers as email: what an action causes (a mention, a review ask, a Concern and, with All activity on, the
    other activity) right after the action's response, and Record the release and Result due from the digest job's
    run. A DM says what happened and the Request, then the comment's or mention's text (up to 280 characters) or the
    review question or Concern reason, escaped for Slack, then the Request's one link and "To change what Lane sends
    you about {workspace}, open Settings, Notifications in Lane." When Slack is disconnected, or can't find the
    person by their Lane email, the item joins their email digest, waiting from its own time, and never goes both
    ways; the saved Slack DM choice is kept for when Slack is back. Personal DMs only.
    **Nothing reaches Slack until Nikhil approves the Slack app** (build plan, "The Slack app") and sets
    `LANE_SLACK_DELIVERY`: until then Settings → Slack says Slack isn't available, there is no connect button and
    nobody can choose Slack DM.
  - **Reversed.** #206's rule that Off still sent Result due, and #195's "Off keeps Result due", are reversed: Off
    sends nothing. The Guests' two fixed emails (taken on and Closed, sent whatever the Guest chose, #212) are
    retired (#626); Guests get those as ordinary items through their email digest, under their own settings.
