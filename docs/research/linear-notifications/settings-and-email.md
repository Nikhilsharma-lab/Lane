# Linear notifications: settings, scope and the email (#610)

Part of [How Linear handles notifications](../linear-notifications.md). Source keys ([N], [I], [API], [CL date] and the rest) are defined there.

## Settings: Settings → Account → Notifications

### Location

- The docs say "Go to Settings > Account > Notifications" [N]. The settings URL is https://linear.app/settings/account/notifications [CL 2023-12-06]. Account is the section for "Personal settings, notifications, and preferences" [CL 2024-12-18].
- The Slack page says "Settings > Personal > Notifications" [S]. That looks like an outdated label. The other sources agree on Account.

### Structure (as documented)

- "Notifications are categorized by channel: Desktop, Mobile, Email, and Slack. A green dot next to a channel means that notification method is enabled, while a gray dot means it is disabled." [N]
- "To enable a notification, select the notification method you'd like to configure and click the toggle to turn on the notification. You can then enable or disable each notification type." [N]
- "Notifications are grouped. For example, the status-changes category includes issue completions and cancelations, urgent-priority changes, and changes to blocking relationships. You cannot select only status changes." [N]
- From the 2024 redesign: "The Notifications page is now organized by channel: desktop, mobile, email, and Slack. For each notification channel, you'll be able to customize which types of messages you want to receive from a streamlined list of options." [CL 2024-12-18]
- The Email channel has a "Notification format" selector: digest or immediate [N].
- The same page also holds Linear's own emails: "You can customize the types of updates you'd like to receive from Linear, such as changelogs, DPA updates and other communications." [N] The API fields are `subscribedToChangelog`, `subscribedToDPA`, `subscribedToInviteAccepted`, `subscribedToPrivacyLegalUpdates` and `subscribedToGeneralMarketingCommunications` [API].
- View subscriptions you've set up appear here: "manage the subscription in notification settings" [CV]. Project notifications can also be enabled here [PN].

### Categories (API enum `NotificationCategory`)

`appsAndIntegrations`, `assignments`, `billing`, `commentsAndReplies`, `customers`, `documentChanges`, `feed`, `loops`, `mentions`, `postsAndUpdates`, `reactions`, `reminders`, `reviews`, `statusChanges`, `subscriptions`, `system`, `triage` [API].

- The UI labels aren't documented. The only one quoted in the docs is "Status changes" [N].
- Delivery needs two switches to be on: "A category must be enabled for its channel, and the channel itself must also be enabled, for delivery." [API]
- `NotificationCategoryPreferencesInput` (the update input) has every category except `system`. So `system` cannot be changed through the API, and probably not in the UI either. That is inferred; the docs are silent.

### Defaults for a new user

- Documented: email is in digest mode by default ("By default, notifications are grouped into digests") [N]. Linear picks Priority-tab contents by default [I]. Pulse follows the workspace default until the user changes it [P] [API: "Null if the user has not set a preference and will use the workspace default"].
- The schema says the API returns "Effective notification preferences ... including defaults for preferences you have not set" [API]. So per-category defaults exist, but their values aren't published.
- Silent: which channels are on by default, and which categories are on by default for each channel.

### Per workspace or per account

- Per workspace, inferred from the API rather than stated in the docs. `User` is "A person or application account in a workspace". `UserSettings` holds `notificationCategoryPreferences`, `notificationChannelPreferences` and `notificationDeliveryPreferences`, and "The user that these settings belong to" is that per-workspace user [API].
- Personal Slack is also per workspace: "the same Slack account cannot be linked to another user in this Linear workspace" [API].
- The docs never say whether someone in two workspaces sets notifications twice. The data model implies they do.

## The email itself

- **Subject and body:** the docs don't describe the format. The changelog only mentions fixes: "Fixed overly long email subjects for pull request comment notifications" [CL 2026-01-22], "Improved pull request titles in notification emails to look like links" [CL 2026-11-05], and AI change summaries "appear in inbox, email, and Slack notifications for document and project description changes" [CL 2025-05-20]. Digests are "a summary of unread notifications" [N].
- **Unsubscribe:** "Notification emails now include unsubscribe metadata to allow email clients to display unsubscribe actions" [CL 2023-08-30]. A fix covered "email unsubscribe links in digest emails" [CL 2023-10-12]. Another fixed unsubscribing that "only unsubscribed you from one type of notification rather than email digests altogether" [CL 2023-09-28]. So the email unsubscribe link turns off digests as a whole. The API's `emailUnsubscribe` takes a token and one of these types: "invite-accepted, privacy-legal-updates, changelog, marketing, product-updates, or unread-notification-reminder". The token "changes email preferences for the selected category; it does not remove workspace membership or change other notification channels" [API].
- Outbound notifications "are now marked as auto-generated" (RFC 3834) [CL 2026-04-30]. Notification emails aren't sent to deactivated users [CL 2026-07-20].
- **What can't be turned off:**
  - The Inbox (all notifications arrive there) [I].
  - Notifications about your own actions never happen, and you can't turn them on [N].
  - The `system` category is missing from the update input [API]. That is inferred.
  - Silent: whether security, auth or billing emails are exempt from these settings.
