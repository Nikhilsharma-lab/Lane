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

- **@mentions + subscriber model — THESIS REFUSAL.** What: rich text @mention parsing, auto-subscribe
  mentioned users, `IssueSubscriber` table (any user subscribes to any issue and gets all activity
  notifications). Why: the subscriber model is watch-all-activity surveillance machinery — exactly
  the kind of "performance through surveillance" Lane's thesis refuses. @mentions require rich text
  editing, user lookup UI, and subscriber management — significant surface area for a tool that
  believes individual support beats observation. This is NOT a backlog item. It is a deliberate
  thesis-based refusal. Plane ref: `IssueSubscriber` model, `notification_task.py` subscriber logic,
  `<mention-component>` HTML parsing. Trigger: revisit ONLY if per-individual notification (creator/
  assignee/commenter) proves insufficient for real teams. The bar is "people are missing things they
  need to act on," not "people want to watch everything."

- ~~**Email notifications beyond authentication and workspace invitations.**~~ BUILT for Needs-you items only
  (#195 item 2, #206, 2026-10-25, on the integration branch): one email per item, once, through Resend, switched
  off until approved (`LANE_EMAIL_DELIVERY`, `CRON_SECRET`; see REQUIREMENTS.md "Inbox delivery"). Still deferred:
  email for For-your-information activity (comments, pickup, Done), which stays inside Lane by design.
  Trigger for that remainder: real pilot users repeatedly miss activity the Inbox should have made actionable.

- ~~**Notification preferences.**~~ BUILT as one choice per person per workspace (#206): Email (default),
  Slack DM (while an Admin has Slack connected, #207) or Off. Per-type toggles stay deferred; trigger: people ask to
  keep one kind of Needs-you email and stop another.

- **Switching Inbox email on.** What: set `LANE_EMAIL_DELIVERY=1`, `RESEND_API_KEY`, `LANE_EMAIL_FROM` (a domain
  verified in Resend) and `CRON_SECRET`, and add `"crons": [{ "path": "/api/inbox/daily", "schedule": "0 7 * * *" }]`
  to `vercel.json` in the same change. Why: built behind the switch so nothing is sent before approval. Trigger:
  Nikhil approves the email service and migration 0041 is on the target database.

- **Switching Slack DM on.** What: create the Lane Slack app as the #195 build plan describes ("The Slack app"), then
  set `LANE_SLACK_DELIVERY=1`, `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET` and `LANE_SLACK_TOKEN_KEY`. Why: built behind
  the switch (#207) so nothing reaches Slack before approval; until then Settings → Slack says Slack isn't available
  and nobody can choose Slack DM. Trigger: Nikhil approves the Slack app and migration 0042 is on the target database.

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
