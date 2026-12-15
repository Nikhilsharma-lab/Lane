# Membership and notifications (§10, continued)

Part of `REQUIREMENTS.md`, which lists every part. Its scope rule applies here: only **Approved — current** is build authority.

## Membership and notifications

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
    the Request; a token for anyone else reads as "@someone", on the Request page as in the email, and notifies no
    one. A mention reaches the person as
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
    after the oldest other item, whichever is sooner. Its subject is a fixed string of Lane's own words for the
    kinds of item and their counts (Nikhil, 2026-12-15, replacing #620 story 75's workspace in the subject;
    `CODING_STANDARDS.md`, "Subjects and From names are fixed strings"). One item says what it is ("You were
    mentioned in Lane", "A review is waiting for you in Lane"). Several name up to two kinds and count the rest ("2
    reviews need you, and 3 comments in Lane", "1 mention and 4 comments in Lane", "1 result due, 2 mentions and 4
    more in Lane"). Kinds are named in one order: what needs you (a Concern, a review, Result due, Record the
    release), then what came to you directly (a mention, a handover, a Guest submission, your submission taken on),
    then answers to a review you asked for (a Concern, Looks good), then activity (a comment, Closed, Release
    recorded, Done, picked up). No actor name, Request title or workspace name is in it, and it never says "update";
    those go in the body, which opens with the workspace's name. Every subject is in `email-digest-subject.ts`.
    A comment's or mention's text comes with it, up to 280 characters, read through the item's link to its comment.
    Each item goes in at most one email; items the cap leaves out are never sent later. The footer says
    which workspace and address it's for and links to Settings → Notifications and the unsubscribe page, and the
    email carries the one-click `List-Unsubscribe` headers. The job, `GET /api/inbox/digest`, is protected by
    `CRON_SECRET` (approved in #613) and replaces both the email sent right after an action and the daily job:
    `GET /api/inbox/daily` and its `vercel.json` entry are gone. Nothing schedules the digest job yet; the switch-on
    change (#628) adds its 5-minute schedule after the Vercel Pro upgrade. The email service stays Resend, the
    delivery log (migration 0041) stays, and the email pause still holds every digest. While `LANE_EMAIL_DELIVERY` is
    not `1` the messenger records "would send".
  - **The cut-off (Nikhil, 2026-12-15).** One cut-off for both channels, `LANE_NOTIFICATIONS_CUTOFF` (an ISO time
    with its zone), which #628 sets: nothing that became an Inbox item before it leaves Lane by email or Slack DM.
    While it is unset or not such a time, nothing is sent by email or Slack DM at all (only the recording stand-in
    records "would send"); the run logs it and counts it as failed, and the boot check warns while either channel is
    switched on. It never means "no cut-off".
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
