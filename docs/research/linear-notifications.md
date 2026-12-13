# Research: How Linear handles notifications (#610)

Question: how does Linear handle notifications, end to end? This covers events, subscriptions and mentions, the Inbox, channels, timing, the settings page, scope, and the email itself. The answer needs enough detail to copy or reject each item for Lane (map #609).

Sources, all first-party, read on 2026-12-13:

| Key       | Source                                                                                                                                                                                                                           |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [N]       | Docs: Notifications, https://linear.app/docs/notifications                                                                                                                                                                       |
| [I]       | Docs: Inbox, https://linear.app/docs/inbox                                                                                                                                                                                       |
| [S]       | Docs: Slack integration, https://linear.app/docs/slack                                                                                                                                                                           |
| [PN]      | Docs: Project notifications, https://linear.app/docs/project-notifications                                                                                                                                                       |
| [U]       | Docs: Initiative and project updates, https://linear.app/docs/initiative-and-project-updates                                                                                                                                     |
| [CV]      | Docs: Custom views, https://linear.app/docs/custom-views                                                                                                                                                                         |
| [P]       | Docs: Pulse, https://linear.app/docs/pulse                                                                                                                                                                                       |
| [AP]      | Docs: Account preferences, https://linear.app/docs/account-preferences                                                                                                                                                           |
| [API]     | Linear's public GraphQL schema, `packages/sdk/src/schema.graphql` at linear/linear commit `c63e12e` (2026-12-09): https://github.com/linear/linear/blob/c63e12e087dbdb34deb75bda112d2afbea0e94fe/packages/sdk/src/schema.graphql |
| [CL date] | Linear changelog entry of that date, https://linear.app/changelog (entry URLs are given where known)                                                                                                                             |

There is no `linear.app/docs/subscribe-to-issues` page (it returns "Page not found"). Subscriptions are covered in [N] and [I]. The mobile app docs page also returns "Page not found". Quotes are verbatim. "Silent" means none of the sources above address the point.

## Short answer

- **The Inbox always gets everything.** "You cannot choose which notifications go to your Inbox. All notifications will arrive there" [I]. Desktop, mobile, email and Slack are optional extra channels that "link back to the Inbox notification" [I].
- **Auto-subscribe rules (issues):** you are subscribed when you "create it, are assigned to it, are @mentioned in an issue comment or description", or when you subscribe by hand [N]. A mention in a comment thread subscribes you "to the thread, but not to the overall issue" [N]. The changelog adds more triggers. Since 2025-08-14, "an issue's assignee will always be subscribed to the issue". PR creators are subscribed (2023-08-30). A reaction on a comment subscribes you to its thread (2023-08-16). Commenting appears to subscribe you, but that is inferred from fixes, not documented (see [Subscriptions](linear-notifications/events-and-subscriptions.md#auto-subscribe)).
- **You never get notified about your own actions:** "We do not send notifications for actions you have taken yourself." [N]
- **Settings are a grid: channel (Desktop, Mobile, Email, Slack) × category.** Each channel has a master toggle and per-category toggles. Categories are coarse groups that can't be split further: "You cannot select only status changes" [N]. The API lists 17 categories. One of them (`system`) cannot be changed through the API.
- **Timing:** desktop, mobile and Slack are real-time. Email is either "email digest or immediate delivery". The default is digest: "By default, notifications are grouped into digests and sent based on urgency." Digests "are only sent if you haven't already read the Linear inbox notification" [N]. Linear doesn't publish the urgency delays.
- **Email is a reminder for unread Inbox items.** The API calls the email category `unread-notification-reminder`, and `Notification.emailedAt` is "The time at which an email reminder for this notification was sent" [API]. Emails carry list-unsubscribe metadata (2023-08-30). Linear doesn't document the subject or body format.
- **Scope is per workspace.** A Linear `User` is "A person or application account in a workspace", and `UserSettings` (which holds every notification preference) belongs to that user [API]. The docs never say this directly.
- **Slack has two separate features.** Personal notifications come as a DM from the Linear app and mirror your Inbox. Channel posts are configured per team, project, initiative or view, and anyone can set them up once an admin has connected Slack [S].

## Detail

- [Events, subscriptions and mentions](linear-notifications/events-and-subscriptions.md): which events notify whom, auto-subscribe rules, manual subscribe, and what a mention adds.
- [Inbox, channels and timing](linear-notifications/inbox-channels-timing.md): Inbox behaviour, desktop, mobile, email and Slack (DM vs channel posts), digest timing.
- [Settings, scope and the email](linear-notifications/settings-and-email.md): the Settings → Account → Notifications page, categories, defaults, per-workspace scope, email shape and unsubscribe.

## Where the sources are silent

- Linear's UI label for each category, and the order they appear in on the settings page.
- Per-channel, per-category defaults for a new user.
- The digest delays per urgency level, and which properties count beyond "such as issue status".
- Whether immediate-delivery email is cancelled when you read the Inbox item first.
- How the Priority tab chooses by default.
- Subject line and body layout of notification and digest emails.
- An explicit statement that settings are per workspace. Only the data model shows it.
- The default mobile delivery schedule.
- Whether commenting auto-subscribes you. The changelog implies it; the docs don't list it.
