# Deferred: notifications at scale

Part of `DEFERRED.md`, which lists every trigger. Its authority note applies here: a deferral is not approval to build it.

## NOTIFICATION AT-SCALE — Plane-sourced deferrals (notification recon, 2025-06-20)

Items identified by comparing Lane's notification system against Plane's (`makeplane/plane`).
Each was evaluated as Lane-simpler, thesis-refusal, or adopt-later.

- **Archive notifications.** What: add `archived_at` timestamp, exclude archived from default list,
  archive/unarchive actions. Why: Lane MVP has 4 notification types and tiny teams — archive adds UI
  complexity for no real need yet. Plane ref: `Notification.archived_at`, `NotificationViewSet.archive`/
  `unarchive` views. Trigger: notification list gets unwieldy at volume.

- **Snooze notifications.** What: add `snoozed_till` timestamp, snooze presets (1d/3d/5d/1w/2w/custom),
  re-surface logic, snooze UI per card. Why: useful at scale, overhead at MVP. Plane ref:
  `Notification.snoozed_till`, `NOTIFICATION_SNOOZE_OPTIONS`, `NotificationItemSnoozeOption` component.
  Trigger: notification list gets unwieldy at volume (same as archive).

- **@mentions + subscriber model.** What: rich text @mention parsing, auto-subscribe mentioned users,
  `IssueSubscriber` table (any user subscribes to any issue and gets its activity notifications). Why deferred:
  rich text editing, user lookup UI and subscriber management are significant surface area. It was a thesis
  refusal until 2026-12-13, when Nikhil withdrew the anti-surveillance thesis; it is now an open question for
  the notification model. Plane ref: `IssueSubscriber` model, `notification_task.py` subscriber logic,
  `<mention-component>` HTML parsing. Trigger: the notification-model decision.
  **SPECIFIED by #620 (2026-12-14):** the trigger fired. Subscribers (#621) and mentions in comments (#623) are its
  build tickets; this entry moves to `resolved.md` when both ship. What #620 left out is under "AFTER THE
  NOTIFICATION MODEL" below.

- ~~**Email notifications beyond authentication and workspace invitations.**~~ BUILT for Needs-you items only
  (#195 item 2, #206, 2026-10-25, on the integration branch): one email per item, once, through Resend, switched
  off until approved (`LANE_EMAIL_DELIVERY`, `CRON_SECRET`; see `docs/requirements/membership-and-notifications.md`,
  "Notifications"). Still deferred: email for For-your-information activity (comments, pickup, Done), which stays
  inside Lane by design.
  Trigger for that remainder: real pilot users repeatedly miss activity the Inbox should have made actionable.
  **SPECIFIED by #620 (2026-12-14):** the remainder is in the email digest (#626), behind each person's All activity
  switch, and the one email per item it replaces goes with it. **BUILT by #626 (2026-12-14, on the integration
  branch):** the digest is built and switched off like the rest.

- ~~**Notification preferences.**~~ BUILT as one choice per person per workspace (#206): Email (default),
  Slack DM (while an Admin has Slack connected, #207) or Off. #620 reshapes it into Settings → Notifications (#624):
  Allow notifications, Send to, and All activity. A channel grid and account-wide settings are refused (#614, #615).
  Per-type toggles stay deferred; trigger: people ask to keep one kind of email and stop another.

- **Switching Inbox email on.** What, in order: Nikhil upgrades Lane to Vercel Pro (approved in #613). Then one
  change (#628) adds the email digest's 5-minute schedule (`/api/inbox/digest`) to `vercel.json`, sets the cut-off
  (`LANE_EMAIL_CUTOFF`, an ISO time) so that nothing that was an Inbox item before it is ever emailed, and sets `LANE_EMAIL_DELIVERY=1`, `RESEND_API_KEY`, `LANE_EMAIL_FROM` (a
  domain verified in Resend) and `CRON_SECRET`. It goes to staging first, is walked there, then goes to production.
  Why: the digest is built behind the switch so nothing is sent before approval, and a 5-minute schedule fails to
  deploy on Hobby. The daily job and its `vercel.json` entry are already gone (#626). Trigger: Nikhil
  approves the email service, Lane is on Vercel Pro, and the digest's migrations are on the target database.

- **Switching Slack DM on.** What: create the Lane Slack app as the #195 build plan describes ("The Slack app"), then
  set `LANE_SLACK_DELIVERY=1`, `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET` and `LANE_SLACK_TOKEN_KEY`. Why: built behind
  the switch (#207) so nothing reaches Slack before approval; until then Settings → Slack says Slack isn't available
  and nobody can choose Slack DM. **BUILT by #627 (2026-12-15, on the integration branch):** every due item goes as
  its own DM in real time, and the digest job's run sends the time-caused ones, so Slack DM also needs the digest
  job scheduled (#628). Open before switch-on: Slack has no cut-off like `LANE_EMAIL_CUTOFF`, so someone who first
  chooses Slack DM is sent, one DM each, every unread item that may leave Lane and was never emailed (any from
  before the email cut-off included). Trigger: Nikhil approves the Slack app and migration 0042 is on the target
  database.

- **Switching billing enforcement on.** What: set `LANE_BILLING_ENFORCED=1`. Why: Free Requests are counted and
  shown (#213) but nothing is blocked, so pilot workspaces are never stopped before billing is approved. The switch
  also turns on paying (#214): checkout is offered only while it is on. Trigger, all of: about 10 target teams have
  been asked what they'd pay (and the $30/$36 prices confirmed or changed in `src/lib/billing-plan-rules.ts`); Lane
  is on Supabase Pro and Vercel Pro (`AGENTS.md`: no payment on Hobby); Nikhil approves Stripe as an external
  service; migrations 0046, 0047 and 0048 are on the target database; and the five Stripe names in `.env.example` are set
  (the webhook endpoint, the two per-seat prices matching Lane's, and the 40%-for-24-months founding coupon).
  Without the Stripe names, switching it on would leave a workspace with no way to pay (the server warns by name).
  Also in Stripe (#216), migration 0049 on the target database first: send the webhook endpoint
  `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`,
  `customer.subscription.paused` and `customer.subscription.resumed`; set up the customer portal so customers can
  update payment methods, see invoice history, switch between the yearly and monthly prices (same product), and
  cancel at the end of the billing period; and under subscription retries, cancel the subscription when all retries
  fail (an unpaid plan stays lapsed until the card is updated otherwise).
  Before switching on, also update the wording that says Lane is free (#236): `/terms` drops "free pilot" (its
  description, the line under the title and §2) and states the paid plans, and Nikhil signs off the legal text.
  Settings → Billing needs no edit: its "Lane is free during the pilot" line and the pilot's refusal to pay show only
  while billing is off (Build 8, #287).

- **Notification tabs (All/Mentions).** What: tabbed notification panel with separate unread counts
  per tab. Why: without @mentions there's only one category. Plane ref: `NOTIFICATION_TABS` constant,
  `ENotificationTab` enum, `UnreadNotificationEndpoint` (returns `total_unread` + `mention_unread`).
  Trigger: a second notification category exists that warrants its own tab.
  **2026-12-14: this trigger has fired** (mentions are a second category, #620). The reassessment is Nikhil's
  decision; nothing here is built by it.

- **Notification filters (created/assigned/subscribed).** What: filter chips on the notification list
  by relationship to the request. Why: low volume makes filtering unnecessary. Plane ref:
  `ENotificationFilterType` enum, `FILTER_TYPE_OPTIONS`, filter logic in `NotificationViewSet.list`.
  Trigger: team size / notification volume makes scanning the full list slow.

- **Cursor pagination for notifications.** What: replace the Inbox page's `LIMIT 100` (`INBOX_LIMIT`, #204; the
  bell popover's 30 is gone) with cursor-based pagination + "load more." Why: read items clear, so 100 unread is
  more than enough for MVP volumes; Mark all read still clears every item. Plane ref: `BasePaginator` mixin,
  `ENotificationLoader.PAGINATION_LOADER`, `NotificationCardListRoot` "load more" UI.
  Trigger: people regularly hit the 100-item cap.

- **Notification panel form (inbox pane / dedicated route).** What: Lane uses a popover; Plane uses
  a dedicated `/notifications` route with a master-detail two-pane layout (notification list 3/12 +
  issue peek 9/12, side by side). Why deferred: Plane's PRIMARY driver is peek coexistence — read a
  request beside the notification list without navigating away. Lane lacks this interaction: clicking
  a notification navigates to `/requests/{id}` as a full page. The popover is the correct form for a
  flat list with no coexisting detail pane. Plane ref: `notifications/layout.tsx` (two-pane flex),
  `notifications/page.tsx` → `NotificationsRoot` (renders `IssuePeekOverview` in the right pane),
  `NotificationsSidebarRoot` (`w-3/12` sidebar that persists alongside peek). Trigger (primary): a
  request peek/preview interaction exists (read a request without leaving the current page). Trigger
  (secondary): notification surface gains tabs/filters/snooze needing dedicated vertical room.
  Reassess to route-based two-pane when either trigger lands.
  **2026-10-21: the primary trigger has fired** (the Request preview on the list, plan item 2.12). The
  reassessment is Nikhil's decision; nothing here is built by it, and the popover stays as it is.

## AFTER THE NOTIFICATION MODEL (#620) — when people ask for more than it built

Deferred by the notifications spec ([#620](https://github.com/Nikhilsharma-lab/Lane/issues/620), Out of Scope).
Each entry has its own trigger.

- **Mentions in the Problem to solve, Goal and PRD.** What: @mentions in a Request's own fields, not only in
  comments. Why: #620 keeps mentions to comments, which can't be edited, so a mention never changes after it's
  posted. Trigger: someone asks for them.

- **An Inbox item for a Follow-up Request.** What: an item telling a Request's subscribers that a Follow-up Request
  was filed from it. Why: #612 left Follow-up Requests out of the events. Trigger: someone asks for it.

- **Slack channel posts.** What: Request updates posted to a Slack channel, and Slack events, slash commands and
  capture. Why: Lane's Slack is personal DMs only (#207, #620), and `AGENTS.md` bans the rest. Trigger: a paying
  customer asks.

- **A separate sender or quota for notifications.** What: a Resend sender or quota for notifications, apart from
  sign-in codes. Why: digests send far fewer emails than one per item, and the email pause keeps sign-in codes
  first. Trigger: the email pause holds digests on more than two days in a month, or notifications reach half of
  Resend's daily limit.

- **HTML email.** What: an HTML version of the email digest. Why: the digest is plain text, like every email Lane
  sends today. Trigger: people say plain-text digests are hard to read.

- **Showing a Request's subscriber list.** What: showing who is subscribed to a Request, and adding or removing
  other people. Why: in #620 subscribing is personal, so each person sees and changes only their own. Trigger:
  someone asks who is subscribed.
