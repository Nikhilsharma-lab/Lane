# Lane

Lane tracks product Requests from the first ask, through the work, to the measured result of that work.
This file is Lane's locked vocabulary: use these terms, and never rename them to the words under _Avoid_.

## People

**Requester**:
The one person who owns a Request's outcome and is the only one who can close it. This is whoever created the Request, unless an admin hands it over to someone else.
_Avoid_: Owner, release and outcome owner, creator (when meaning who closes)

**Reviewer**:
A teammate asked for an optional "Looks good" or "Raise a concern" before the work is picked up. Their answer never blocks pickup. See Reviewing a Request.
_Avoid_: Approver, agreement

**Profile label**:
PM, Designer or Developer: a person's usual contribution, chosen at onboarding and editable in Settings. It
never changes what the person can see or do.
_Avoid_: Functional tag, permission, tier

## Workspace roles

Every person in a workspace has exactly one of these four roles. Roles never mix: someone who needs to see
everything and also file Requests is a Member.

**Admin**:
A Member who also manages the workspace's people and settings. Takes a paid seat.
_Avoid_: Owner

**Member**:
A person who files and works Requests: picks them up, reviews them, records Releases and closes them. Takes a
paid seat.
_Avoid_: User, seat (when meaning the person)

**Guest**:
A free person who files Requests and sees only their own. A Member takes each submission on as its Requester.
_Avoid_: Submitter, external requester, contributor

**Viewer**:
A free person who sees everything a Member sees, except managing people, and changes nothing: no filing,
commenting or reviewing. Nothing ever needs a Viewer.
_Avoid_: View-only member, observer, read-only member, stakeholder

**Paid seat**:
What each Admin and Member takes. Guests and Viewers are free and unlimited.
_Avoid_: License, creator, maker

**Free Requests**:
The first four Requests every workspace gets before it pays, with no time limit. Deleting one does not give
it back.
_Avoid_: Trial, free plan, credits

## A Request

**Request**:
One ask for product work, tracked from the first ask to the measured result. It is the unit Lane is built around.
_Avoid_: Ticket, task

**Intake**:
Where a Request is first written and passes the AI gate before it is saved.
_Avoid_: Backlog

**Title**:
The name a Request goes by everywhere, in the words its author typed. The Problem to solve shows under it on the
Request page, never in its place.
_Avoid_: Problem to solve (as the Request's name), summary

**Problem to solve**:
The problem Lane's AI draws out of a Request whose author described a solution, confirmed by the author. Changing
only the Title never redraws it.
_Avoid_: Reframed problem, problem statement

**Goal**:
What a Request aims for, set before it is picked up: the end value of a metric (such as "80%, from 62%"), or a
Pass/fail check. A Request with nothing to measure says No measurable impact instead, with a reason. A result reads
plainly against its goal ("4 points above the goal"), never as a pass or a miss. For a Guest submission, the Member
who takes it on sets the goal.
_Avoid_: Prediction, Expected impact, target, forecast
_Note_: decided in #235 (2026-10-26) and built in #261. Stored names keep the old words (the `expected_impact`
column, the first-run `prediction` step key); nothing people see says them.

**PRD**:
The document that says what a Request with a Goal to measure should deliver and why, as a file or a link; a
design brief counts. Such a Request is never picked up without one. A Request with No measurable impact needs
none: its reason stands in. Labelled "PRD or brief" where it is asked for.
_Avoid_: Spec, brief (on its own)

## Request status

A Request has one status line that is shown everywhere:
**Open → In progress → Done → Measuring → Closed**

**Open**:
Nobody has picked the Request up yet. It can still be deleted.

**In progress**:
Someone has picked the Request up and is working on it.

**Done**:
The work is finished but has not reached its audience yet.

**Reopen**:
Taking a Done Request back to In progress, allowed for 15 minutes after it was marked Done, until the release is recorded. A Closed Request never reopens.
_Avoid_: Undo Done

**Release**:
The recorded moment the work reached its agreed audience. A release starts Measuring.
_Avoid_: Launch, ship, deploy
_Exception (2026-10-26)_: "Shipped" is allowed only in the Outcome report ("What we shipped", the At a glance count).

**Measuring**:
The work is live, and Lane is waiting for the measurement due date so the Requester can record the result.

**Closed**:
The Requester recorded the actual result against what was expected. The result can be good, neutral or bad. A closed Request never reopens.
_Avoid_: Complete, successful, resolved

**Closed without a result**:
A form of Closed for picked-up work that could not be measured, such as work that was rolled back. It always carries a reason.
_Avoid_: Exception, cancelled, superseded

## After closing

**Correction**:
A fix the Requester adds to a closed Request. It sits beside the original record, and the original stays visible.
_Avoid_: Edit, amendment

**Follow-up Request**:
A new Request linked to a released one, for further work. It starts again at Open, and reviewers answer it again. It is not a **Reopen**: a released or Closed Request never goes back, so further work is a new Request.
_Avoid_: Calling a follow-up a reopen, child Request

**Original Request**:
The released Request a Follow-up Request links back to. A Follow-up Request can itself be the original of a later one.
_Avoid_: Parent

## Linking Requests

**Same problem link**:
A link a Member or Admin makes by hand to say two Requests tackle the same problem. Linked Requests form one
group: joining any Request in it joins them all. It can be added at any status and never changes a closed record.
Guests never see it.
_Avoid_: Related link, duplicate, parent

**Iteration**:
One Request in a Same problem group, numbered in the order the Requests were created, such as "3rd iteration".
A Follow-up Request is not an iteration unless it is also linked as Same problem. Design rounds inside Figma are
not iterations in Lane.
_Avoid_: Attempt, try, version, round

## Reviewing a Request

**Reviewer** (detail):
A workspace member or admin on a paid seat, asked to look at a Request before work starts. Guests and
email addresses without a seat cannot be Reviewers. Optional; a Request may have none.
_Avoid_: approver, agreement seat, participant

**Review answer**:
A Reviewer's response: **Looks good**, or **Raise a concern** with a reason. Editing the Request clears it.
_Avoid_: decision, approval, changes requested

**Concern**:
A Review answer that raises a concern. It stays open until that Reviewer changes their answer or the
Request is edited.
_Avoid_: objection, block

**Concern marker**:
The "N concerns" note on a Request row in the list.

**Pickup confirmation**:
The "Pick up anyway?" question asked when a Request with open concerns or unanswered reviews is picked up.
_Avoid_: gate, block

**Design link**:
The saved link to a Request's design, normally in Figma. Design discussion and decisions happen in Figma.

## Inbox

**Inbox**:
A person's own list of what needs them and what happened to their work in Lane.
_Avoid_: Notifications, feed, activity

**Needs you**:
An Inbox item only you can act on: a review asked of you, a concern on your Request, a Release to record,
or a result due. It clears itself once the thing is done, and it never repeats.
_Avoid_: Reminder, task, to-do

**For your information**:
An Inbox item telling you something happened: on a Request you're subscribed to, or to you directly, such as a mention, a handover or an accepted invite. It clears when you read it.
_Avoid_: update

**Subscriber**:
Someone who gets a Request's For-your-information items.

**Mention**:
Naming a person in a comment so that it reaches them.

**Notification**:
An email or Slack message that brings Inbox items to you outside Lane. Sign-in codes and invitations are not notifications.
_Avoid_: Inbox delivery, alert

**Email digest**:
One email listing a person's unread Inbox items that haven't been sent yet, sent a few minutes after the first of them. It replaces "one email per item".

## Reporting

**Outcome report**:
The shared page showing everything Released in a month, quarter or year, with each Request's goal and
its result once known, grouped by Project. It is built from Request records, kept up to date as results
arrive, and never shows people.
_Avoid_: What we shipped, dashboard, impact summary, scorecard

**What we learned**:
The optional one line a Requester adds when closing a Request. It shows on the Request and in the Outcome report.
_Avoid_: Retro, lesson, notes

**Quarter note**:
An optional short note an admin writes for one quarter, shown at the end of that quarter's Outcome report.
_Avoid_: Summary, commentary

## Metrics

**Metrics library**:
The workspace's shared list of Metric definitions. Every metric on a goal or guardrail is picked from it.
It never holds numbers.
_Avoid_: Metric catalogue, KPI list

**Metric definition**:
One entry in the Metrics library: a name, a unit, a link to where the metric lives, and an optional line on
how it is counted. It names the one thing it counts, such as checkout completion rate, never a family such as
conversion rate. Results add up only when they share a Metric definition, audience and window. A change in
what is counted makes a new Metric definition, not an edit.
_Avoid_: KPI

**Custom metric**:
One of the workspace's own Metric definitions, as Settings → Metrics lists them under "Custom metrics": every one
the workspace saved, whether an Admin described it or someone added it from a Standard metric. Only Admins create
one from nothing. Accepted 2026-12-12, reversing #523 story 105, which kept "custom metric" out of copy, code and
tests.
_Avoid_: Workspace metric, my metric

**Standard metric**:
A widely used way of counting, such as task completion rate, that Lane offers to every workspace. It is not
a Metric definition and is never measured on its own: adding one makes a Metric definition for the one thing it
counts, such as checkout task completion rate, and it then shows under Custom metrics.
_Avoid_: Starter metric, template, default metric, industry metric

**Pass/fail check**:
A yes-or-no goal, such as "keyboard users can finish checkout". It is not a Metric
definition and never adds up. Its result is Passed or Didn't pass, in those words everywhere.
_Avoid_: Metric, test

## Talking to Lane

**Bug report**:
A message any signed-in person sends to Lane's operator about Lane itself going wrong. It is never a Request,
and their workspace never sees it.
_Avoid_: Feedback, ticket, issue (in product copy)

## Reserved words

Words held for ideas Lane has not built. If one of these ideas returns, it uses this word.

**Ideas**:
A lighter capture than a Request, kept as an unbuilt hypothesis.
_Avoid_: Idea board

**Active Requests**:
Held for a future grouping of Requests; not yet defined.
_Avoid_: Streams

**Prove**:
The last of the five design stages (Sense, Frame, Diverge, Converge, Prove), all deferred.
_Avoid_: Sign-off

## Retired words

**Agreement**:
The named PM/Designer/Developer gate that Reviewers replaced on 2026-10-21. Say Reviewer or Review answer.

**Prediction** / **Expected impact**:
What a Request aims for, renamed Goal on 2026-10-26 because "goal" is the standard analytics word. Say Goal.

**Design review** / **Ask for review**:
Lane's former in-app design feedback rounds, retired on 2026-10-18. Saved rounds keep only their Design link.
