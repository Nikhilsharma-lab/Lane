# Decision ledger (§15)

Part of `REQUIREMENTS.md`, which lists every part. Its scope rule applies here: only **Approved — current** is build authority.

## 15. Decision ledger

### Locked

- Problem-first Intake with AI classification and submitter-confirmed reframing.
- PM / Designer / Developer are labels, not permissions.
- **2026-09-24:** workspace-first onboarding with Clerk Membership required; choose the functional label
  only after an active organization exists, then enter Requests.
- Work lifecycle remains Open → In progress → Done (2026-10-22: shown as one status line with Measuring and Closed, §5).
- **2026-10-09:** Mark Done can be undone from the Requests list (and from Request detail once it is
  migrated, 2026-10-10) for 15 minutes after the move: the Request returns to In Progress and its Done
  notification is withdrawn. This is the undo of Mark Done, offered to the same members who can mark Done,
  not a reverse lifecycle move; Closed outcomes never reopen this way.
  2026-11-09 (#278): the 15 minutes count from the saved Done time, so an unrelated edit can't restart them,
  and Request detail's Done step offers this undo as **Reopen** until the release is recorded.
- **2026-10-09:** Saved priority (none, urgent, high, medium, low) is a triage signal members set from the
  list; it does not assign people or start work.
- **2026-10-18:** Design review happens entirely in Figma. Lane retains design links and Request tracking;
  no in-app reviewer picker, review feedback form, decisions or new review notifications. Historical
  review data remains stored; links from those records remain accessible. This supersedes Ask for review
  from 2026-10-09 and does not add a Figma integration.
- **2026-10-21:** Optional reviewers replace the named PM/Designer/Developer agreement and every later trio
  plan (§4.4). Readiness checklists guide the person doing the work and never block; after pickup a material
  change becomes a linked replacement Request; pickup by any member is the only assignment.
- **2026-10-20:** Workspace search scope approved as shipped (plan item 2.8): Requests and Projects, matched by
  saved code, title, description and Goal text; status, type and created-date filters; recent
  searches (in memory only); a result preview, in a bottom sheet on narrow screens. Rich result rows stay
  (title, metadata, snippet, date). Enter on an exact saved code (case-insensitive) opens that Request and
  an exact code ranks first; Enter on other results previews them and Cmd or Ctrl+Enter opens them. Dates
  and the created-date filter use the viewer's local days. No new routes, tables or AI calls.
- **2026-10-21:** Phase 2 critique decisions (Nikhil; `docs/design-system/page-quality-2026-11-03.md`). The error frames'
  "let us know" links to the support address the privacy policy names (`uselaneapp@gmail.com`). Onboarding
  offers "Wrong account? Sign out". While the problem check runs, the composer's X and Esc cancel it and keep
  the draft; saving and uploading still hold the dialog. Group by Assignee keeps its per-person counts.
  Request detail shows a Status or Priority the viewer cannot change as plain glyph and text, not a chip
  (replacing the 2026-10-18 matching-chip rule for read-only values). When Clerk cannot load, sign-in and
  sign-up say so with a Reload button instead of a skeleton that never resolves.
- **2026-10-10 launch decisions** (`docs/superpowers/plans/2026-10-10-mvp-launch-linear.md` §8, defaults
  accepted by Nikhil): a free, invite-only pilot for design leads at small product teams; server and
  database co-located in Tokyo (`hnd1` + `ap-northeast-1`); optimistic UI un-deferred as a launch
  requirement; early production cutover for one or two pilot teams, then one small increment per PR;
  read-only GET route handlers for search, reviewers, notifications and the unread count are approved as
  new routes; error monitoring, Speed Insights and an uptime monitor; Supabase Pro when real pilot data
  arrives; a filtered result count in the Requests toolbar; the Geist preview retired; the Linear-derived
  token values re-authored as Lane-owned tokens before any page sign-off; "Intake" names the flow and
  "New Request" the action and breadcrumb. The creation-to-outcome replan is a sketch session before
  Phase 2, not waived.
- One status line (2026-10-22, #127): Open → In progress → Done → Measuring → Closed, derived, never stored.
- Done does not mean outcome closure.
- The Requester closes and corrects; any active non-guest member records, corrects or voids the release; a workspace Admin may hand the Request to a new Requester after pickup when the Requester has lost access (2026-10-22, #127).
- Truthful exception outcomes may close a Request: inconclusive, measurement unavailable, not launched or
  cancelled, rolled back, or superseded.
- Design work is nonlinear and artifact-led; continuous text logging is not required.
- ~~No individual performance scoring or surveillance.~~ Withdrawn 2026-12-13 by Nikhil (`thesis-and-access.md`).
- Arc registry/MCP source → local Arc composition → Storybook → implementation → verification is the product frontend workflow.
- **2026-12-15 (review of spec [#620](https://github.com/Nikhilsharma-lab/Lane/issues/620)'s integration
  branch):** the email digest's subject is a fixed string, per `CODING_STANDARDS.md` ("Subjects and From names are
  fixed strings"): no actor name, Request title or workspace name, and no "update". The workspace, who acted and the
  Request go in the body. This overrides story 75's "in which workspace". The subject names the kinds of item in
  Lane's own words, which the rule allows: one item says what it is ("You were mentioned in Lane"); several name up
  to two kinds, Needs you first, and count the rest ("1 result due, 2 mentions and 4 more in Lane"). And email and Slack DM share
  one cut-off, `LANE_NOTIFICATIONS_CUTOFF`: nothing that became an item before it leaves Lane by either channel, and
  without a valid one nothing is sent. Approved — target; `membership-and-notifications.md` holds the rules.
- **2026-12-14 (map [#609](https://github.com/Nikhilsharma-lab/Lane/issues/609), spec
  [#620](https://github.com/Nikhilsharma-lab/Lane/issues/620)):** Lane notifies the way Linear and Figma do. Each
  Request has subscribers, comments can mention people, and Settings → Notifications replaces Inbox delivery: one
  Allow notifications switch, Email or Slack DM, and All activity. Email is a digest of unread Inbox items, sent by
  a 5-minute job once Lane is on Vercel Pro; Slack DM is real time. Off now sends nothing, Result due included, and
  Guests join the same model with All activity on. Approved — target; `membership-and-notifications.md`
  holds the rules.

**Confirmed 2026-09-28:**

_Superseded in part on 2026-10-21: optional reviewers replace the trio alignment, assignment and readiness
sign-off rules recorded here (§4.4 and the 2026-10-21 Locked entry). Kept as history._

- Named PM / Designer / Developer alignment before commitment or execution; a specific recorded concern blocks
  progression. No creator/admin/timeout override. Replacement cannot erase dissent (§4.4).
- Bounded discovery or delivery commitment; no mandatory linear exploration or diary (§4.4, §4.7).
- Creator assignment, unassigned Designer self-pickup and admin assignment; assignment is not start permission.
  The trio agrees a start window; admins help resolve capacity conflicts without bypassing alignment (§4.6).
- One primary success criterion, numeric or otherwise verifiable, with starting point, target, evidence,
  window and relevant guardrails; preserve versions and never rewrite post-release targets (§4.5).
- Complete readiness for the agreed build and release, using existing evidence and concise confirmations (§4.8–4.9).
- Closed cannot reopen. Use append-only factual corrections or a freshly aligned follow-up for new work;
  post-release follow-ups do not erase outstanding measurement (§5).
- Reconcile canonical docs now; plan alignment first. No application/schema/deployment changes authorized yet.

### Remaining focused design/implementation decisions

- Final interaction labels and compact field presentation; how a material change after pickup is told
  apart from an ordinary correction.
- Guest-created Request sponsorship is decided as Guest submissions taken on by a Member (#212, §Workspace permission tiers). Requester handover is decided (§5, 2026-10-22); neither weakens guest isolation.
- Detailed partial-rollout representation, measurement-source handling and append-only correction authority.
- Large-journey unit of work and relationships beyond the confirmed follow-up link.
- Select the first bounded agent task.
- Journey representation and Request-to-journey relationships that make the shared record useful.
- Validate the locally implemented Goal creation/review/detail controls, including unknown
  baselines and both measurement modes. Discovery/bug handling beyond creation, period basis, compatible-metric
  aggregation and shared-result deduplication remain focused design/implementation decisions.
- Define any additional workspace-level process signals beyond the confirmed outcome summaries.
- **Approved 2026-10-26 (Nikhil, #235; amends the 2026-10-09 entry):** saved priority may also be set from
  Request detail, by the same members and with the same meaning (a triage signal that assigns no one and starts
  no work), and only while the Request is Open, as on the list. After pickup it shows read-only at every status,
  Done and Closed included. (The 2026-10-13 proposal's priority edit on a Done Request no longer arises.)

### Foundation clarification — confirmed 2026-10-06

_Superseded in part on 2026-10-21: optional reviewers replace the trio alignment, assignment and readiness
sign-off rules recorded here (§4.4 and the 2026-10-21 Locked entry). Kept as history._

- Lane's two foundations are a single source of truth for the product/journeys and expected-versus-actual
  impact at Request and quarterly/yearly product levels.
- The goal is set during Request creation, before design/delivery, and agreed by the named
  PM, Designer and Developer before progression. Existing no-bypass and material-realignment rules remain.
- The person who submitted the Request records actual results at the agreed post-launch window and owns
  closure. A PM label or named PM seat does not replace that ownership.
- Ordinary closure requires actual results; positive results are not required. A separately recorded
  exception with a reason may close and is excluded from measured-impact totals. These two ownership and
  exception choices were explicitly answered by Nikhil in the same conversation.
- Current AI review is not stakeholder agreement; current Mark Done is not outcome closure. Neither guard
  is implemented by this documentation. Replan the creation-to-outcome UX before continuing page polish.
  **2026-10-10:** that replan is scheduled as a sketch session before Phase 2 of the launch plan (where
  alignment and outcome will sit on the composer and on detail); Phases 0 and 1 are plumbing, not page
  polish.
  **2026-10-11:** Nikhil signed the sketch (`docs/superpowers/plans/2026-10-11-creation-to-outcome-sketch.md`).
  Detail reads in journey order with Alignment and Outcome sections; the panel and the 44px strip summarize
  them. Decisions: naming the other two seats is optional at creation; the creator always holds one seat,
  never taken from the profile label; after a recorded concern only the creator revises the Request; the
  assignee label is "Assignee", not "Owner"; and only a workspace admin changes an existing assignee or
  replaces a named PM, Designer or Developer (this narrows §4.6: the creator still assigns into an empty slot
  and an unassigned Designer may still pick up; replacement still never erases a concern). Phase 2 reserves
  this structure and renders none of it until the alignment and outcome increments are approved.
  **2026-10-13:** Nikhil chose a centred dialog for the New Request composer; /intake is a launcher under the page strip.

### Scope amendment — 2026-09-28

Nikhil confirmed the full contract and the proposal to reconcile existing requirements/roadmap before coding.
The older “outcome learning is only an unselected hypothesis until a paying customer asks” wording is superseded
for the specific Request-level contract above. Requests remains the product surface; this is not permission
to add a suite, an engineering tracker, integrations, background automation or individual performance metrics.

The 2026-10-06 Goal creation/review/detail increment is separately authorized and implemented
locally and verified. Optional reviewers replaced the planned trio alignment on 2026-10-21. Every further
implementation, schema, new route, AI capability and release still needs its explicit approval gate. Current
release evidence and operational gates are unchanged. Historical planning snapshots do not override this dated amendment.
