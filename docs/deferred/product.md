# Deferred: product

Part of `DEFERRED.md`, which lists every trigger. Its authority note applies here: a deferral is not approval to build it.

## AFTER REQUESTS VISUAL REVIEW — property and lifecycle decisions

- **Saved Request codes/priority and additional context-menu capabilities.** The 2026-10-08 Linear preview uses illustrative IDs and in-memory edits. Nikhil explicitly chose to plan extra statuses/features separately. Resolve the decisions in [Request properties follow-up](../superpowers/plans/2026-10-08-request-properties-follow-up.md) before any schema/action work. The production three-status lifecycle and REQUIREMENTS.md remain authoritative; no unsupported Linear menu action is implicitly approved. The plan now includes the live Filter/Display/list-summary audit, status-to-outcome mapping, multi-value filters, preference persistence, completed recency, sub-grouping and explicit adoption/refusal gates.

## VIEWER ROLE-CHANGE — when assignment cleanup is needed

- **Demoting an assigned Member to Viewer leaves in-progress assignments dangling.** The Viewer cannot pick up
  or mark Done, but an assignment may remain. The older claim of a shipped Owner reassignment action was not
  verified and must not be used as a recovery guarantee. The confirmed target allows attributable admin
  reassignment; this is not implemented yet. Specify recovery in an assignment plan; automatic unassignment remains a separately scoped choice.
  — Guest role-change increment; the Guest role retired in #660 and the same gap is the Viewer's.

## GUEST INTAKE — invited Guest filing retired; public / anonymous deferred

- **Invited Guest filing retired with #660.** Lane has three roles, Admin, Member and Viewer, and nobody files
  for free: only Admins and Members file Requests. Migration 0066 drops the Guest-only schema, after
  `scripts/guests/` deletes the Guests and what they filed.
- **Public / anonymous Intake remains deferred.** A requester with no invited workspace membership would
  need a separate token-scoped or public auth path. Trigger and Plane reference live in **GUEST / EXTERNAL
  INTAKE** below.

## COMMENT PAGINATION / READ ACTION — when comments get a standalone fetch

- **Comment reads are by `requestId` alone, org-gated only transitively** through the request-detail page's
  `notFound()` boundary (request.orgId !== session orgId → 404). Secure today because there is no standalone
  comment read path. A future `getComments` action or pagination endpoint **must** scope by org (join through
  request, `WHERE request.org_id = session orgId`) — do not rely on the page gate alone.
  — Danger-day read-scoping audit.

## GUEST / EXTERNAL INTAKE — when external requesters are added

- **Public/anonymous intake (Plane deploy-board style).** What: allow non-invited users to submit
  requests via a public link, without workspace membership. Why: free filing was a way round paid seats, so
  invited Guest filing retired in #660 and only Admins and Members file. Plane ref: Plane's deploy board / intake with status filtering
  (`issue_intake__status__in=[0, 2, -2]` in notification views). Trigger: decision to accept
  non-invited submissions.

## COMMAND PALETTE BUTTON — when phone users need the palette

- **A phone way into the ⌘K palette.** What: a button or bar on phones that opens the command palette.
  Why deferred: desktop got its **Jump to… ⌘K** bar under the account row in Build 4 (#268, from #239 and
  #230 item 2), shown only with the sidebar expanded. Phones keep the Search button and their usual buttons,
  because two search-like boxes would confuse on a small screen, and everything the palette offers stays
  reachable through the navigation, the Request buttons and the row menus. Trigger: usability rounds or
  support show phone users looking for one place to type what they want, or the phone shell is redesigned.
  — spec #101 (Q14), recorded by #107, 2026-10-22; narrowed to phones by #268, 2026-11-02.

## RELEASED OPERATIONAL WORK — when a team wants to report operational work as released

- **Release No measurable impact work without a measurement window.** What: let a Request whose Goal is No
  measurable impact record that it is live without a result due date, then close as released operational work,
  so the Outcome report lists it with its reason as `REQUIREMENTS.md` §15 intends ("Released operational work is
  listed with its reason"; operational work is never in a total). Why deferred: Build 6 took the smaller rule
  (#309, Nikhil, 2026-11-12). These Requests offer no Record release, the server refuses one, and the Requester
  closes them as Closed without a result, "Can’t be measured". Releasing them needs a migration, because 0029's
  `valid_release_fact` requires `dueDate`, `startDate` and `windowKind` on every release record. It also needs a
  way to close a released operational Request, since closing today means a measured result or Closed without a
  result. Until then this work shows under Closed without a result, never as released. Trigger: the first Request
  a team wants to report as released operational work, or Nikhil's decision, whichever comes first.
  — #309, recorded by the Builds 5 and 6 handoff (#256), 2026-11-15.

## SCORE UNIT — when a beta team asks for NPS or SUS

- **Net Promoter Score and System Usability Scale as Standard metrics.** What: add NPS (−100 to 100) and SUS (0
  to 100) to the Standard metrics list. Why deferred: neither is a percentage, count or time, and
  `metric_definitions.unit` allows only percent, count, seconds and minutes. A "score" unit is a schema change and
  also changes how results read ("+8 points") and whether they add up. The first list of seven fits today's units.
  Trigger: the first beta team that asks to measure NPS or SUS, or Nikhil's decision, whichever comes first.
  — [#494](https://github.com/Nikhilsharma-lab/Lane/issues/494), Nikhil, 2026-12-05.

## NEEDS A PRD VIEW — when people ask to find the Requests that need a PRD

- **A "Needs a PRD or brief" status view or filter.** What: a way to list only the Open, measured Requests without
  a PRD, beside the status views and saved views. Why deferred: the PRD rule (#497) ships with the list's warning
  badge on those rows and pickup's refusal message, and the spec chose no new filter or status view
  ([#523](https://github.com/Nikhilsharma-lab/Lane/issues/523)). Trigger: people ask to find these Requests, or
  Nikhil's decision, whichever comes first. — #523 (ticket #534), 2026-12-07.

## SLUG ROUTING — when workspace slugs enter URLs

- **Reserved-slug guard.** What: block workspace names that slugify to reserved app paths (`app`, `api`,
  `login`, `signup`, `settings`, `onboarding`, `auth`, `intake`, `requests`, `invite`). Why deferred:
  workspace slugs are NOT used in URLs today — routing is by org UUID, not slug — so no collision is
  possible. Plane ref: Plane validates slugs against restricted URLs at workspace creation
  (`RESTRICTED_WORKSPACE_SLUGS`). Trigger: when workspace slugs are introduced into routing
  (e.g. `/{slug}/requests`). — slug-collision recon, 2026-06-26.

## REPORTER FOLLOW-UP — when a reporter asks what happened to a Bug report, or reports pass about 20 a month

- **A reporter's list of their past Bug reports.** What: a place where a person sees the Bug reports they sent and
  whether each is open or closed. Why deferred: with no table, the list would read back from
  `lane-bug-reports` and match people by the email in each issue body, which is fragile. It needs new UI, its
  status lags once the fix moves to a public Lane issue, and the list empties itself as closed reports are
  deleted after 90 days. There are no live users yet, and Nikhil can answer a reporter by email.
  — [#606](https://github.com/Nikhilsharma-lab/Lane/issues/606), Nikhil, 2026-12-14.
- **A "fixed" email when a Bug report closes.** What: Lane emails the reporter "The bug you reported is fixed."
  Why deferred: it needs a new email, a workflow that runs when a report closes, and the cross-repo auto-close from
  [#595](https://github.com/Nikhilsharma-lab/Lane/issues/595) working. Take it before the list if the trigger
  fires. — [#606](https://github.com/Nikhilsharma-lab/Lane/issues/606), Nikhil, 2026-12-14.
