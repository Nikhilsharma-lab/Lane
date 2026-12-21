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
supports understanding team/product effectiveness.

> **2026-12-13, decided by Nikhil:** the belief "surveillance produces performance; support produces truth" and the
> refusals built on it are withdrawn. Measuring, ranking, timing or profiling an individual is no longer refused;
> like any feature, each needs its own approval before it is built.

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

- No velocity tracking.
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
- **Viewer** (#195 item 4, #210; comments since #661, spec #660; on the integration branch): free. Reads
  everything a Member reads (Requests, Impact with the Outcome report, the Metrics library) except Members
  management, and comments on Requests, where they can @mention anyone in the workspace. A Viewer changes no
  Request: no filing, reviewing, picking up, Releases, links, labels, Projects, uploads, closing or editing
  definitions. Controls they can't use are hidden and every change is refused on the server, even on a Request
  they filed before becoming a Viewer. Viewers get no Needs-you items. Their own comment subscribes them to the
  Request, and so does a mention when they have no subscription yet, so its For-your-information items reach them
  under their own notification settings. They keep their own profile label and read state.

Lane has three roles. The Guest role, a free person who filed Requests and saw only their own, retired in #660:
nobody files for free, and a stored `guest` role grants nothing. Migration 0066 drops the Guest-only schema once
`scripts/guests/` has deleted the Guests and what they filed.

Admins and Members are paid seats; Viewers are free. In Settings → Members an Admin invites people
as, and changes anyone else's role to, Admin, Member or Viewer, in every workspace (#333 Q15), and removes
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
PM is not a permission gate. Any active Admin or Member may record, correct or void its release (#127).

---
