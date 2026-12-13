# Linear notifications: events, subscriptions and mentions (#610)

Part of [How Linear handles notifications](../linear-notifications.md). Source keys ([N], [I], [API], [CL date] and the rest) are defined there.

## Events: what creates a notification, and for whom

### Documented in the docs

- **Subscribed issues:** "You'll receive an Inbox notification for key events on your subscribed issues." [I] The docs don't list the "key events" for issues in one place. The API list below is the closest thing to a full list.
- **Status changes:** "When 'Status changes' is selected in Notification settings, issue completions and cancelations will notify you if you subscribe to the issue." The status-changes group "includes issue completions and cancelations, urgent-priority changes, and changes to blocking relationships." [N] Entering any other specific status doesn't notify subscribers. For that the docs say: "consider setting up a view subscription" [N].
- **Project subscriptions (personal):** "receive a notification in your Inbox whenever a new issue is created in the project, a comment or change is made to the project description, an issue is marked as completed or canceled, or a new project update is posted." [PN]
- **View subscriptions:** "Select whether you'd like to be notified for when an issue is added to the view, marked completed or canceled, or both." Also: "you won't receive notifications in views you subscribe to for actions you take yourself." [CV]
- **Project and initiative update comments:** "The person who wrote the update and anyone who participates in the thread will receive notifications in their Linear Inbox." [U]
- **Pulse (feed summary):** daily or weekly summaries go to the Inbox "around 6:00 AM in your local time". They cover projects where "You're a member of the project", "The project rolls up to an initiative you own", "You explicitly subscribed the project", and similar rules [P]. Admins set the workspace default cadence: "Weekly on Mondays, every weekday, or never". A user's own choice overrides it [P].
- **Triage responsibility:** "You can select specific members of your workspace to receive notifications of new issues or be automatically assigned to them." [docs/triage]
- **Reminders:** "set issue reminders for an issue, document, project or initiative and receive a notification to your Inbox at the selected time." [I]

### Changelog additions (for whom)

- Unblocked issues notify subscribers too: "We now notify an issue's subscribers in addition to its assignee when an issue becomes unblocked" [CL 2024-06-20].
- SLAs: "When SLAs are at risk of being breached or become breached, subscribers receive a notification immediately." Extra SLA options exist "for issues you are not subscribed to" [CL 2023-03-16, https://linear.app/changelog/2023-03-16-slas].
- Triage queue: notifications "for when an issue is added to a team's triage queue". You opt in from the team header [CL 2023-04-05].
- Threaded comments: "When a threaded comment is sent to an issue you subscribe to, you'll receive a notification to your inbox." [CL 2023-02-09, https://linear.app/changelog/2023-02-09-threaded-comments]
- Assignees learn about deletes: "Added notifications to inform assignees when an issue is deleted or restored" [CL 2026-02-05].
- Mentions collapse into one notification: "When you are mentioned in a comment, you will now only receive a comment mention notification rather than both a comment mention notification and a notification that you were subscribed to the issue" [CL 2023-07-20].
- Deduplication: "Redundant 'Issue added to view' notifications are skipped if you already received a triage notification for the same issue" [CL 2025-08-14].
- Project leads: "Project leads are now, by default, subscribed to new issues in their projects" [CL 2025-05-15].

### Event types in the API

[API] `Notification.type` is a string, "Notification type. Determines the kind of event that triggered this notification". The webhook union names the core issue types: `IssueAssignedToYou`, `IssueUnassignedFromYou`, `IssueNewComment`, `IssueCommentMention`, `IssueMention`, `IssueCommentReaction`, `IssueEmojiReaction` and `IssueStatusChanged`, the last described as "A terminal issue status change notification type". `enum OtherNotificationType` lists the rest. The issue entries are: `issueAddedToTriage`, `issueAddedToView`, `issueBlocking`, `issueCreated`, `issueDue`, `issuePriorityUrgent`, `issueReminder`, `issueReopened`, `issueSlaBreached`, `issueSlaHighRisk`, `issueStatusChangedAll`, `issueSubscribed`, `issueThreadResolved`, `issueUnblocked`, `issueUnsubscribed` and `triageResponsibilityIssueAddedToTriage`. It also has parallel families for documents, projects, project milestones, initiatives, project, initiative and team updates, pull requests, customers, and `system`. One example is `issueSubscribed`, which notifies someone that another user subscribed them.

## Subscriptions and mentions

### Auto-subscribe

- Docs: "You are automatically subscribed to an issue when you create it, are assigned to it, are @mentioned in an issue comment or description, or if you use the menu in the Activity section to subscribe manually. If you are @mentioned in a comment in an issue thread, you will be automatically subscribed to the thread, but not to the overall issue." [N]
- Assignee: "Going forward, an issue's assignee will always be subscribed to the issue" [CL 2025-08-14].
- PR creators: "Creators for PRs attached to an issue will now be subscribed to the issue" [CL 2023-08-30, https://linear.app/changelog/2023-08-30-mentions].
- Reactions: "You can now subscribe to a comment thread by leaving a reaction on any comment in a thread" [CL 2023-08-16].
- Commenting: the docs don't list it. Two changelog items imply it. One reads "Your user account will no longer be subscribed to issues when creating comments using actor=application via an OAuth application" [CL 2022-10-13]. The other reads "Fixed a bug where it was not possible to unsubscribe from an issue after adding a comment" [CL 2025-08-21].
- Projects: "When a user is assigned as a project lead or a project member, they are automatically subscribed to receiving project update notifications" [CL 2023-12-06]. "Project members are now automatically subscribed to notifications for changes in the project description or milestone descriptions" [CL 2025-08-14].
- Documents: you're auto-subscribed to "Documents you create" and "Project descriptions when you're a lead or member" [CL 2024-10-10, https://linear.app/changelog/2024-10-10-document-subscriptions].
- Duplicates: "When marking an issue as duplicate, its subscribers will now be moved to the canonical issue" [CL 2023-08-03].
- Threads: "Subscribing to issues now subscribes you to all existing issue threads." [CL 2024-09-19]. Agent threads are an exception: "Issue subscribers are no longer automatically subscribed to new comment threads used for agent interaction to reduce spam" [CL 2025-08-14].

### Manual subscribe and unsubscribe

- "press Shift S to subscribe or Cmd/Ctrl Shift S to unsubscribe. View all subscribed issues under My Issues > Subscribed." [N]
- From the Inbox: "you must click into it first and then unsubscribe use Shift S, the button in the top menu bar, or the unsubscribe option in the Activity feed." [I]
- You can subscribe other people. In the API, `issueSubscribe` accepts "Omit both userId and userEmail to subscribe yourself, or provide one of them to choose another workspace user" [API]. In the issue's activity header, "Selecting/deselecting a user in the issue activity header now correctly subscribes/unsubscribes from issue and all comment threads" [CL 2025-11-20].
- Slack actions include "subscribe/unsubscribe from an issue, all directly from Slack" [CL 2021-09-29, https://linear.app/changelog/2021-09-29-slack-notification-actions].
- Manual unsubscribes stick. A fix stopped mentions from re-subscribing people "even if they had manually unsubscribed" [CL 2025-08-21]. Another: "Editing a comment with mentioned users no longer re-subscribes mentioned users to the issue" [CL 2025-04-30].
- Subscriptions to non-issue things (team, project, initiative, cycle, label, custom view, customer, user view) are separate `NotificationSubscription` records. Each has an `active` flag and a list of `notificationSubscriptionTypes` [API]. Issue subscriptions are just the `Issue.subscribers` list.

### What a mention does that a subscription doesn't

- A mention subscribes you to the thread (comment) or the issue (description) [N]. It also produces its own notification type (`IssueMention` or `IssueCommentMention`) in its own category, `mentions`, so you can route mentions to channels separately from general subscription traffic [API]. Since 2023-07-20 a comment mention replaces the "you were subscribed" notification instead of adding a second one.
- The docs don't say whether mentions use a different email urgency than other notifications.
