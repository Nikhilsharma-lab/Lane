# Product thesis and access model (§1–2)

Part of `REQUIREMENTS.md`, which lists every part. Its scope rule applies here: only **Approved — current** is build authority.

## 1. Product thesis

Lane is a problem-first product operating system for product teams. It helps a team turn an unclear or
solution-shaped request into an understood problem, carry that problem through design and delivery, and learn
what happened after release.

**Two foundations, confirmed 2026-10-06:**

1. **One source of truth for the product.** Requests, agreed decisions, design/development references,
   release history and outcomes must connect in a shared record. A disconnected list of Requests does not
   fulfil this principle. Journeys stay in design tools and are linked, never maintained in Lane (2026-10-24).
2. **Goal compared with actual results.** Set the goal when creating a Request,
   keep it with the Request as work advances, measure after launch over the decided window, and retain the comparison
   and learning. Show Request-level results and cumulative quarterly/yearly product results (§9).

Optional reviewers can look at a Request before work starts; nothing in this chain waits on their sign-off
(§4.4). The submitter owns recording results and closing the Request, even when someone else did the work. The comparison
supports understanding team/product effectiveness; it is not a prediction-accuracy or employee score.

Lane is built on one belief: **surveillance produces performance; support produces truth.** It may measure the
health of a Request and the effectiveness of a workflow, but it must never rank, score, time, or profile an
individual PM, designer, or developer.

### Permanent product principles

- The problem is the unit of attention; a requested solution is not accepted as the problem by default.
- The same product view is available to PMs, Designers, and Developers. These are editable functional labels,
  not permissions.
- Humans own interpretation, ethics, taste, craft, goals, and final decisions.
- AI may clarify, organize, challenge, summarize, and prepare reviewable work. It may not silently decide for
  the team.
- Truthful uncertainty is valid. Lane must not pressure people to fabricate evidence or impact numbers.
- Lane connects the product-development journey; it does not replace specialist tools that already perform a
  job well.
- One user-touchable, independently testable increment is shipped at a time.

### Permanent refusals

- No time tracking, last-active indicators, utilization, velocity, worklogs, activity heat maps, or individual
  performance dashboards.
- No PM calibration scores, designer rankings, developer rankings, leaderboards, or prediction-accuracy
  profiles tied to people.
- No role-specific dashboards or hidden actions based on PM / Designer / Developer labels.
- No mandatory linear design process, mandatory design diary, or continuous text logging.
- No autonomous agent output that cannot be inspected, edited, rejected, or traced to its inputs.
- No feature merely because Plane, Lane Archive, or another product contains it.

---

## 2. Users and access model

### Functional labels

Every profile has one editable label:

- PM
- Designer
- Developer

The label describes the person's usual contribution. It does not change screens, data visibility, lifecycle
actions, or collaboration rights.

### Workspace permission tiers

- **Admin:** workspace administration and membership control.
- **Member:** participates in the shared Request workflow.
- **Guest:** sees and comments on only their own Requests; cannot pick up work or access Members. A Guest
  files without a goal (#195 item 4, #212, on the integration branch): the Request waits, Open, as a
  **Guest submission**, tagged "Waiting to be taken on" on the Requests list for everyone who can see it. An
  Admin or Member takes it on from Request detail and becomes its **Requester** (once; it never moves except by
  the usual handover after pickup), and the editor opens asking them to set the goal. Nobody can pick it up
  until it has been taken on and its goal (a measured result or No measurable impact) is set. The Guest
  stays its author, keeps seeing and commenting on it, and can edit their own words only while it waits; they
  never set the goal. The Guest gets exactly two emails about it, when it is taken on and when it is
  Closed, by Email whatever their delivery choice and only while they are still in the workspace and not a
  Viewer. Comments on it reach the Member who took it on.
- **Viewer** (#195 item 4, #210, on the integration branch): free and read-only. Sees everything a Member
  sees (Requests, Impact with the Outcome report, the Metrics library) except Members management, and changes
  nothing: no filing, commenting, reviewing, picking up, Releases, links, labels, Projects, closing or editing
  definitions. Controls they can't use are hidden and every change is refused on the server, even on a Request
  they filed before becoming a Viewer. Viewers get no Needs-you items and no emails; they keep their own profile
  label and read state.

Admins and Members are paid seats; Guests and Viewers are free. In Settings → Members an Admin invites people
as, and changes anyone else's role to, Admin, Member, Guest or Viewer, in every workspace (#333 Q15), and removes
anyone but themselves after confirming (#333 Q14). Anyone can leave a workspace except its only Admin, so a
workspace always keeps at least one Admin, and all Admins are equal (#333 Q4). A removed person's Requests,
comments and history stay. A removal or role change applies on that person's next click (#333 Q5).

Better Auth, running inside Lane with its tables in Lane's Postgres, is the one authority for accounts, sessions,
workspaces, memberships, roles and invitations. No other Lane table duplicates membership, role or invitation
state. Identity, the active workspace and the role come only from the server-side session and its membership row,
never from client arguments. (#333 Q19, ADR 0008.) Client-supplied user identifiers are never trusted. Every read
and write is constrained to the active workspace.

The two paragraphs above, and what §10 says about accounts, workspaces and invitations, were built in Better Auth
increment 5 and have been in production since the cutover on 2026-12-04 (increment 6, #349).

### Responsibility versus permission

Responsibilities belong to a Request's Requester, its reviewers and its current assignee. The Requester is
the person who created the Request, or whoever an admin handed it to after they lost access. These are
Request-scoped responsibilities, not new global roles.
Changing a profile label never grants review or closure authority. Only the Requester closes the Request;
PM is not a permission gate. Any active non-guest member may record, correct or void its release (#127).

---
