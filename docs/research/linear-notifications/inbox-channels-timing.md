# Linear notifications: Inbox, channels and timing (#610)

Part of [How Linear handles notifications](../linear-notifications.md). Source keys ([N], [I], [API], [CL date] and the rest) are defined there.

## Inbox

- **What lands:** everything (see the [short answer](../linear-notifications.md#short-answer)). There is a cap: "you can have up to 2,000 open notifications in your Inbox at one time. Older notifications beyond that count will not be retained." [I] [N] says these are "automatically archived".
- **Priority tab:** "The Priority tab separates notifications that need your attention from other updates. Linear selects Priority notifications by default." You can customise it with "Inbox settings > Priority filter" [I]. It launched 2026-09-03 (https://linear.app/changelog/2026-09-03-priority-inbox). Linear doesn't publish what it selects by default.
- **Read/unread:** "U to mark as read or unread, Option/Alt U to mark all notifications as read" [I]. Display options include "Show unread first" [I].
- **Delete / archive:** "delete the selected notification with Backspace or delete all read notifications with Shift Backspace" [I]. The Inbox FAQ says "We don't support archiving notifications at this time". But the API has `notificationArchive`, "Archives one of your notifications, removing it from the active inbox" [API], and the mobile launch image shows an "archive the Inbox notification" button [CL 2024-09-19]. So in practice, delete in the UI is archive in the data model.
- **Snooze:** "Snoozing hides a notification from your Inbox until the selected time. When that time arrives, the notification reappears in Inbox." [I] The 2021 launch says "Notifications are automatically un-snoozed if there are new comments or other activity in the issue" [CL 2021-06-17]. The current docs don't repeat this.
- **Grouping:** "The inbox can group several related notifications into one item" [API, `Notification`]. Changelog: "customer request notifications ... are grouped with issue notifications when they relate to the same issue" [CL 2025-09-18].
- **Clears itself when done?** There is no general auto-clear rule. Linear removes or rewrites specific notifications:
  - "When you re-assign an issue, assigned notifications for the previous owner are now deleted" [CL 2021-09-29].
  - "Notifications related to due dates now update to note when the related issue is completed" [CL 2024-10-10].
  - Unread "Slack thread synced" notifications are deleted when the thread is disconnected [CL 2025-09-18].
  - "'Delete all completed' now also removes review requests you already handled" [CL 2026-11-05]. That implies a manual "Delete all completed" action exists. The docs don't describe it.
- **Badge:** unread counts show in the sidebar as "a count or dot" [CL 2024-12-18]. There is "an option to hide sidebar notification badges" [CL 2026-05-14] and a desktop dock badge setting [AP].

## Channels

| Channel | What it sends                                                                                                               | Timing                       | Source     |
| ------- | --------------------------------------------------------------------------------------------------------------------------- | ---------------------------- | ---------- |
| Inbox   | Everything. Can't be turned off.                                                                                            | Immediate                    | [I]        |
| Desktop | Push from the desktop app only. "Linear does not currently support setting up new browser push-notification subscriptions." | Real-time                    | [N]        |
| Mobile  | Push from the iOS/Android app. Has a delivery schedule (below).                                                             | Real-time, inside a schedule | [N], [API] |
| Email   | Digest (default) or immediate. Only unread items.                                                                           | Digest delayed by urgency    | [N]        |
| Slack   | Personal DM from the Linear app, per category                                                                               | Real-time                    | [S], [N]   |

- **Routing between devices:** "Notification delivery may be routed to an active desktop app or browser session." [N] This suggests Linear holds back push when you're active elsewhere. The rule itself isn't documented.
- **Mobile schedule:** "A weekly mobile notification schedule in your user time zone ... Days with delivery must use the same start and end times." "Other channels do not support delivery schedules." [API] The 2024 settings redesign added "the ability to control your notification schedule from the desktop application" [CL 2024-12-18]. The default schedule isn't documented.
- **Slack, personal vs channel posts** [S]:
  - Personal: "Personal Slack notifications can send the same updates you normally receive in Inbox, email, or desktop push notifications. These notifications are sent in a direct message from the Linear app in Slack." You get one: "You can have one active personal Slack connection" [API].
  - Channel posts: these are set up separately from personal notifications. "Team notifications post updates to a specific Slack channel for issue activity, including issue creation, comments, status changes, and project updates." Projects and initiatives are set up "from the individual project or initiative page", where you "Click the bell icon". Views can post "when an issue is added to the view, completed or canceled, or both."
  - Who can set them up: "Once the Slack integration has been configured for your workspace, any user can set up the notification types available to them." Connecting the workspace needs "a Linear admin".
  - Visibility: "Everyone in your Slack workspace will be able to see team and project notifications pushed to Slack channels ... as long as they are part of the Slack channel." [S] That includes people who "aren't part of the Linear workspace" [PN].
  - Slack messages carry actions: comment, assign, and subscribe/unsubscribe [S] [CL 2021-09-29].
- **Microsoft Teams:** project updates can post to Teams channels [CL 2026-04-16]. Linear doesn't document personal Teams notifications.

## Timing

- "Desktop, mobile and Slack notifications are sent in real-time. Email digests send with time delays based on urgency, and are only sent if you haven't already read the Linear inbox notification." [N]
- "There are two settings you can have for email notifications - email digest or immediate delivery. You can select your preferred frequency by clicking on the dropdown arrow in the Notification format selector." [N]
- "Email digests provide a summary of unread notifications. They're configured to send out after a certain amount of time has elapsed depending on properties such as issue status. By default, notifications are grouped into digests and sent based on urgency." [N]
- **What "based on urgency" means:** Linear doesn't publish the delays or the properties beyond "such as issue status". The closest hint is the 2020 settings launch. It treats "when an assigned issue is marked urgent or blocking" as a separate trigger worth routing to more channels [CL 2020-11-19, https://linear.app/changelog/2020-11-19-notification-settings]. That entry is about channel choice, though, not digest delay.
- **Does reading in the Inbox stop the email?** For digests, yes, per the quote above. For "immediate delivery": silent.
- Pulse summaries are a separate digest. They go to the Inbox daily or weekly, around 06:00 local time [P]. API values: `daily`, `weekly`, `never` [API].
