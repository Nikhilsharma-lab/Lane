# Lane Master Product Requirements

> **Status:** Product contract, created 2026-08-14; inception-to-closure contract confirmed 2026-09-28.
> **Purpose:** Define what Lane must do, what it must never do, what is already shipped, and which future
> requirements still need approval before implementation.
> **Scope rule:** A requirement marked **Approved — current** is build authority within the current roadmap
> gate. A requirement marked **Approved — target** or **future contract** is a locked rule but not permission to
> build it before the roadmap gate changes. **Proposed** and **Unresolved** items are never build authority.
> **2026-09-28 authority:** Nikhil confirmed the pipeline and documentation reconciliation. Alignment inside
> Requests is the first increment to plan. Confirmation does not authorize application code, new schema/routes,
> integrations, extra AI calls, migrations, deployment, or the whole pipeline in one build.
> **2026-10-06 foundation clarification:** the shared product/journey record, a goal set at Request
> creation, requester-owned actual-result closure, quarterly/yearly outcome summaries and three-party
> alignment are confirmed product requirements. Documented exception outcomes may close but are excluded
> from measured-impact totals. This strengthens the target; it does not claim those capabilities are live.
> **2026-10-06 implementation status:** Goal creation (Metric or Verified result; then called Expected impact), signed review
> and read-only saved detail are implemented and locally verified. Named trio agreement, launch,
> actual-result closure remains target only. Quarterly/yearly totals are approved (2026-10-23, #151) and built on the integration branch, not yet shipped.
> **2026-10-21 #58 approval:** Named agreement and its persistence contract are approved for local
> implementation/testing. Migration `0028` is prepared; hosted backup, staging acceptance and promotion
> are separate gates. See `docs/superpowers/plans/2026-10-21-request-agreement-persistence.md`.
> **2026-10-21 #59 approval:** Release/measurement implementation is authorized locally, with UTC date boundaries, attributed correction/void recovery, and admin handover when the Requester loses eligible access (who may release, correct and void was widened by #127 below). Relative deadlines use actual exposure; fixed dates stay fixed. See `docs/superpowers/plans/2026-10-21-release-measurement.md`. Hosted migration/acceptance and #60 closure remain separate.
> **2026-10-21 #60 approval:** Measured and exception closure, append-only closure corrections and linked follow-ups are authorized locally with no new table. The Requester closes (measured only from the UTC due date; exceptions any time after pickup with a reason) and corrects; admin handover stays available after closure when the Requester loses access. Every agreed guardrail needs an actual value. Any active non-guest member may create a follow-up after release. See `docs/superpowers/plans/2026-10-21-outcome-closure.md`. Hosted migration `0030` and acceptance remain separate gates; quarter/year totals remain target only.
> **2026-10-21 reviewers (Nikhil, supersedes the #58 trio gate and #60 exception rules above):** No
> required PM/Designer/Developer agreement. The requester may add any number of optional reviewers (none
> is fine); anyone may ask for a review before pickup. Reviewers answer Looks good or Raise a concern
> (with a reason). Reviews never block pickup; open concerns and unanswered reviews are confirmed at
> pickup. Editing the Request resets answers. Before pickup the requester (or an admin) deletes an unwanted
> Request for good. After pickup, work that is rolled back or can't be measured closes without a result
> (Rolled back, Can't be measured, Other with a reason); it stays on record and outside measured impact.
> Migration `0031`.
> **2026-10-22 #127 journey (Nikhil, supersedes the #59/#60 ownership wording above):** One status line,
> Open → In progress → Done → Measuring → Closed, derived from the saved facts. Any active non-guest member
> records, corrects or voids a release while the Request is Done or Measuring and not closed; each change is
> attributed in history. Closing (measured or without a result) and closure corrections stay with the
> Requester only. A workspace admin may hand a Request to a new Requester at any point after pickup
> (including after closure) once the current Requester has lost access. The person who closes is called the
> **Requester** everywhere: not owner, creator or release and outcome owner.
> **2026-10-21 trio plans retired (Nikhil):** Reviewers also replace every later trio plan. Build and
> release readiness are checklists for the person doing the work: they guide, never block, and nobody else
> signs off. Before pickup a change is an edit (which resets reviews); after pickup a material change before
> release becomes a linked replacement Request with its own optional reviewers. Assignment stays pickup by
> any member: no Designer assignment, start window or acknowledgement step. Earlier notes above are history.
> **2026-10-08 sequence selection:** Nikhil chose Request features first over starting trio agreement.
> The current bounded local increment is saved Request codes for list copying and workspace search;
> see `docs/superpowers/plans/2026-10-08-saved-request-codes.md` for its defaults and verification.
> Saved priority followed on 2026-10-09 (`0019`), as did Ask for review (`0018`). Hosted migration/release
> and the broader target pipeline are not implied; the launch sequence and its decisions are in
> `docs/superpowers/plans/2026-10-10-mvp-launch-linear.md` (accepted 2026-10-10).
> **2026-10-18 review boundary:** Nikhil moved design reviews entirely to Figma. Lane tracks the Request
> and keeps its design link; it does not collect review requests, design feedback or reviewer decisions.
> Saved historical review data is retained. This does not introduce Figma integration or change the
> separately planned named alignment contract.
> **2026-10-24 product vision spec (Nikhil, supersedes the journey parts of the 2026-10-06 foundation):**
> Nikhil approved `docs/product-vision-spec.md`, the ranked list of what Lane builds before and after launch.
> Journeys are design work and stay in design tools: Lane links to them and never maintains a journey record.
> Each spec item still needs its own build plan and approval before any code.

This is the product-behaviour master, not a monolithic implementation plan. `AGENTS.md` remains the primary
repository instruction file. `lane-roadmap.md` controls sequence, `DESIGN.md` controls the visual system,
`phase-0-ux-skeleton.md` and approved Paper artboards control journeys and states, and focused implementation
plans control code changes. If those documents disagree, work stops until the conflict is reconciled.

---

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

## 3. Product scope and authority

### Approved — current implementation scope

The current implementation is the Requests loop. This inventory is not a production-readiness claim. Production
moved from Clerk to Better Auth on 2026-12-04 and passed its smoke test that day; the release evidence is in
`docs/operations/better-auth-cutover.md` and its cutover log, #420.

1. Better Auth authentication on Lane's own forms: sign up, email verification, sign in, password recovery, and
   invite acceptance.
2. Onboarding: workspace creation or joining from a pending invitation → functional label → Requests.
3. Intake: title, freeform description, Goal (three choices, none preselected and never chosen by a label:
   Metric, Pass/fail check or No measurable impact; #491, #525), optional Project, Request
   type, related link, private attachments, and the AI problem gate. The Goal is implemented locally
   through signed review and save; local checks passed.
4. Requests board: one shared workspace board grouped Open / In Progress / Done, with an optional status
   filter, saved `LAN-n` codes, saved priority, and the workspace search pane (`/`): Requests and Projects
   by saved code, title, description and Goal text; status, type and created-date filters (the
   viewer's local days); recent searches; a result preview (a bottom sheet on narrow screens); Enter on an
   exact saved code opens that Request (scope approved 2026-10-20). The Request preview (Space, the row menu's
   Preview or a click on the row) sits beside the list in windows 1280px and wider with a mouse; narrower windows,
   phones and touch screens open the Request's own page, and a window narrowed below 1280px closes the preview.
   The list summary also sits beside the list on desktop and opens as a bottom panel on phones; the two never
   show at once (#240 decisions 2 to 4, Build 5 of #256).
5. Request detail: problem, supporting context, saved Goal, assignment, lifecycle actions,
   attachments, coordination comments and saved design links. Design review discussion and decisions stay
   in Figma (2026-10-18); the earlier Ask for review workflow is retired. The Goal summary is
   implemented and locally verified.
6. Members and invitations: Better Auth, inside Lane (§2), holds invitations, roles and memberships; Lane
   emails each invitation. Lane supplies no parallel invite tokens or membership mutations.
7. Profile settings: editable functional label and browser-local System / Light / Dark preference.
8. Invited-guest isolation and lightweight in-app notifications supporting the Requests loop.

### Approved — target contract, confirmed 2026-09-28; not fully implemented

The confirmed journey is:

**Create (optionally ask reviewers) → Pick up → Explore as needed → Check build readiness → Build →
Check release readiness → Release → Measure → Requester closes → Follow-up Request if further work is needed.**

- Reviewers are optional and never block progression (§4.4). Readiness checklists guide the person doing the
  work; they never block and need no one else's sign-off.
- Discovery and delivery are different commitments; exploration is nonlinear and requires no design diary.
- Picking up assigns the Request to that person and starts work.
- The goal is recorded at creation. One primary success
  criterion, relevant guardrails, complete build/release readiness and evidence support delivery. Numeric
  impact is not compulsory where an observable acceptance criterion is more appropriate.
- Done and Closed remain separate steps. The Requester closes, including Closed without a result. Closed
  never reopens; further work uses a linked follow-up with its own reviewers and its own Requester.
- Overview / Work / Build / Outcome may organize information without becoming mandatory workflow stages.
- Quarterly/yearly outcome summaries are confirmed target scope, derived from Request records with
  compatible metrics and no duplicate attribution (§9); no separate reporting route is selected yet.

Goal creation/review/detail is the current bounded local implementation, with validation in
progress. Optional reviewers replaced the planned trio alignment on 2026-10-21 (§4.4). Later parts of this target are
sequenced in `lane-roadmap.md`, not independently authorized by this contract.

2026-10-11 bounded Intake addition, explicitly approved by Nikhil: new primary metric units default
to `%` and remain editable. Either Goal kind may include one optional guardrail with
an absolute At most / At least numeric limit and an explicitly entered unit. The Goal
options menu opens a separate inset editor after the complete primary fields. Add/Save changes
collapses it to a sentence with Edit/Remove; Cancel restores the prior guardrail. Pending edits
survive draft recovery and must be added or cancelled before review. Committed guardrails are
preserved through signed review and saved Request detail. Count units should state their period;
percentage definitions should name their population. Relative change limits are deferred. This
uses the existing goal JSON record (the `expected_impact` column) and adds no monitoring or outcome closure.

2026-10-20 guardrail simplification, explicitly approved by Nikhil: a guardrail is metric +
comparison + threshold value/unit. Comparisons are less than, greater than, equal to,
less than or equal to, and greater than or equal to. Guardrails do not ask for current
values and missing guardrail baselines do not block pickup. Primary baseline requirements
remain. Historical values are preserved; new measurement snapshots use version 3.
Existing at_most and at_least retain inclusive meanings. No automatic monitoring is added.

2026-10-20 follow-up, explicitly approved by Nikhil: comparison menus put selection left and green symbols right, without brackets. The threshold field sits directly beside the comparison. Every numeric editor value offers Percentage (%), Count, Minutes and Seconds in the field. Custom metric creation uses search plus an inline Create metric action, with no separate name or unit form. New/edited numeric plans use version 4; v2/v3 saved validation remains unchanged. Switching seconds/minutes converts numbers; incompatible unit changes clear numbers. Selecting the same metric preserves its values. Custom names remain within the existing Request JSON; no catalogue table or route is added.

**Metrics library supersession — 2026-10-25 (#195, approved by Nikhil):** the "no catalogue table or route" line above is
superseded. Each workspace has a Metrics library of Metric definitions (name, unit, optional link, optional how-it's-counted
line) with an append-only history, owned by one module (`src/lib/metrics-library.ts`). Built so far (#196): the two tables
(migration 0037) and Settings → Metrics (`/settings/metrics`, Members and Admins; Guests are refused) listing active
definitions, showing "Add where this lives" when there is no link.
Goals still save names in the Request JSON until the picker work in #195 lands.
**Standard metrics and the empty library — 2026-12-05 (#494, approved by Nikhil; built in spec #523):** a new workspace's
Metrics library starts empty, and Lane adds no Metric definition to it. Instead Lane offers seven Standard metrics, one list
in code for every workspace (Task completion rate, Time on task, Error rate, Conversion rate, Feature adoption rate, CSAT,
Retention rate; wording in #495). A Standard metric is a way of counting, never a Metric definition or measured on its own.
Members and Admins see them in the goal's metric popup, below the workspace's own metrics, and in Settings → Metrics' Add
metric. Picking one asks one question, suggests a name the person can change, and saves an ordinary Metric definition through
the library's add path; if an active definition has that name, Lane offers it instead. Viewers and Guests are offered none.
This replaces the seven starter metrics (Conversion rate, Action count and others) that Lane filled on a workspace's first
read from #196: nothing writes a starter any more. In existing workspaces migration 0059 archived each starter that no
Request's goal or guardrail used and nobody had renamed, with a history entry saying Lane archived it. Starters in use, or
renamed, stay as they are for their Admins to archive or merge, and every starter row keeps its `starter_key`.
Inline add (#199) supersedes the 2026-10-20 inline "Create metric" with no name or unit form: when the picker finds no
metric with the typed name, Members and Admins add one from the picker with a name and a unit only. It is added to the
library with a history entry and selected on the main metric or guardrail. An active definition with that name is offered
instead. Guests can't add.
Each definition's page (#203) lists every Request that used it, from the Impact read model (`buildDefinitionUses`), so
visibility and result rules match the Impact page: main-metric uses and guardrail uses apart, each grouped by Project, with
the goal beside actual (a guardrail's limit beside what was measured). A result still waiting shows as still due, with
its due date once released, never as zero; a Request closed without a result shows its reason. A definition merged into
this one brings its Requests; a merged-away definition's page points to the one they now count under. Nothing is grouped,
totalled or ranked by person.
Merging (#202): on a definition's page an Admin merges it with another definition in the same unit and chooses which one
is kept; different units are refused, and Members and Guests are refused on the server and see no merge controls. The kept
definition is unchanged; the other is marked "merged into" it, leaves the picker and the main list, and links to the kept
one. Both histories record the merge. Requests are not rewritten: their metrics resolve through the link, so Impact totals
combine at once. There is no unmerge, and a merged-away definition can't be merged again. An archived definition can be
merged away or kept.

2026-10-12 Intake simplification, explicitly approved by Nikhil: do not ask the requester where
they will check the result. Source/method is no longer required at creation; previously saved
source details remain preserved and readable. Keep the compact “Check in [X] days” interval.
This retains the existing post-launch review interval; it does not schedule notifications or
automatically close Requests. The Requester still records results and closes.

### Explicitly not authorized yet

- Any readiness, outcome, amendment or follow-up storage/screens, or success-criterion work beyond
  the approved Goal creation/review/detail increment, before the relevant focused plan is approved.
- Handoff briefs, iteration summaries, prediction confidence, or individual calibration.
- Figma, analytics, GitHub, Linear, or other product integrations.
- Agent workflows beyond the shipped Intake gate.
- New design-stage, phase, track, initiative, epic, or custom-workflow systems.

The target contract replaces the older claim that Request-level outcomes are merely an unselected idea.
It does not lift unrelated feature bans or authorize agent workflows. Validate each increment before the next.

---

## 4. End-to-end Request journey

### 4.1 Create the Request — Approved current

Anyone allowed by workspace access may submit a Request. The Request begins with the underlying problem, not
a prescribed interface or implementation.

Current Intake supports:

- A short title.
- A freeform description of the need or observed problem, including any useful context or feedback.
- The Goal as Metric or Verified result, preserved through signed review and saved detail; locally
  implemented and locally verified. Current value may remain unknown; drafts may remain incomplete.
- Optional Project and multiple Labels.
- An optional **Add link** control revealing the **Related link** field.
- Optional private attachments.

**Compact New Request decision — 2026-10-06:** the new form does not ask for affected people, desired
change, observed evidence or uncertainty in separate inputs, and has no Details or Feedback & links pills.
People can include that context in their description. Existing saved Request context and the four legacy
data keys, draft schema and signed-review tokens remain intact; nonempty earlier draft values appear in a
read-only **Details from your earlier draft** section during composition and review. This is a form
simplification, not a deletion of the target readiness/evidence contract or a backend migration.

**PRD rule — 2026-12-04 ([#497](https://github.com/Nikhilsharma-lab/Lane/issues/497), narrowed by #496 and #515):**
a Request whose Goal is measured (a Metric or a Pass/fail check) needs a **PRD** ("PRD or brief": one file or one
https link, such as a PRD, design brief or campaign brief) before it can be picked up. No measurable impact needs
none; its reason stands in. The rule reads only the Goal, never labels. The PRD is optional while writing, so drafts
and quick filings still work; only the Requester (the creator, or the Member who took on a Guest submission) or an
Admin adds, replaces or removes it, only while the Request is Open, and it is fixed from pickup. A Guest may add one
until their submission is taken on. Pickup (single, bulk and ⌘K) refuses a measured Open Request without one with
"This Request requires a PRD or brief.", after the Guest, goal and measurement-plan reasons; the server and the
database both enforce it. The list shows "Needs a PRD or brief" on such Requests ("Waiting to be taken on" instead
on a Guest submission not yet taken on). Lane checks only that a PRD exists, never reads or judges it. It applied
to Open Requests straight away, with nothing backfilled; Requests picked up before the rule stay without one and
show no warning. A Follow-up's Requester may copy the parent's PRD with one click. Research files and other
documents may still support any Request as attachments or links.

**Approved bounded increment — 2026-10-05:** Projects are persistent workspace work areas such as B2B App,
B2C App, Website or Marketing. Anyone in the active workspace can create one from the Request composer.
Each Request may have one Project and one Request type (Bug, Improvement or New feature), both optional and
unset initially. Project grouping does not assign people, set priority or start work. Request type does not
replace or predetermine the AI framing classification. Preserve guest own-Request access when exposing
Project options. The approved implementation covers persistence, composer selection/creation and display/
filtering in existing Requests views; no separate Project management page. See
`docs/superpowers/plans/2026-10-05-request-projects-and-types.md` for implementation and verification status.

**Labels supersession — 2026-10-20:** Nikhil approved replacing the single Request type control with
multiple reusable workspace Labels. Bug, Improvement and New feature remain defaults, and existing
saved types become the corresponding labels. Any non-guest workspace member may create custom labels
from the shared New/Edit picker; guests cannot create labels. Labels share presentation across detail,
rows and filters. New feature retains its existing measurement-readiness meaning; labels never bypass
the AI gate, Open-only editing or creator/admin authorization. No label-management screen is added.
Migration `0024` is authorized only on verified, backed-up staging; production remains untouched.

**Project label scope follow-up — 2026-10-20:** Nikhil subsequently approved Workspace and Project
scopes, while retaining the separate Project assignment pill. Creation offers Workspace or the Request's
currently selected Project; without a Project, choose one on the Request first. Project labels are
available only for that Project. Changing Project preserves selected labels in the draft and requires
explicit removal of incompatible labels before saving. Existing labels remain workspace-wide.
Migration `0025` follows the same verified-backup and staging-only boundary. The picker matches name
prefixes as typed; Create new label appears only for nonempty text with no matches, then scope and
colour choices. Count changes keep the trigger content mounted, with identical round-dot sizes.

### 4.2 Pass the AI gate — Approved current

Before saving, the Intake gate classifies the submission as:

- Problem
- Solution
- Hybrid

For a solution or hybrid, Lane proposes a problem-framed version and explains why. The submitter may edit the
reframe and must confirm it before saving. The gate must preserve the submitter's meaning, expose uncertainty,
and fail recoverably. It must not fabricate user evidence.

Editing an Open Request runs the gate again only when its description changes (#280, 2026-11-09; code only, no
schema change). A title-only edit keeps the saved classification, "Problem to solve" and "Suggested change". When a
re-check would change or remove either, the review step shows them before and after saving.

### 4.3 Save and expose the Request — Current implementation; target constraint added

An accepted Request appears on the shared board. Every non-guest member sees the same board and may open the
same Request. A guest sees only Requests they created; no broader guest entitlement is approved.

A saved Request stays Open until a member picks it up. Reviewers may be asked while it is Open; their
answers inform the person picking up and never block it (§4.4).

### 4.4 Optional reviewers — Approved for local implementation (2026-10-21)

Supersedes the named PM/Designer/Developer agreement gate. Workspace membership remains the access boundary.

- While creating a Request, the requester may add reviewers: "Add people who should look at this before
  work starts. Optional." Any number up to 20, including none.
- Before pickup, the requester and any member may add reviewers, with an optional short question (for
  example a designer asking a developer whether it can be built). Only the requester or an admin removes one.
- Reviewers are Admins and Members only: the paid seats (#195 item 4, #211, on the integration branch).
  Guests, Viewers, email addresses, pending invitations, the person adding, and the requester cannot be
  reviewers; the server refuses them. The picker lists only Admins and Members and says "Only Admins and
  Members can review. Not listed? Ask an admin to invite them." (an Admin gets a link to invite them as a
  Member instead). Each row shows the person's profile role as information only. A reviewer who stops being
  an Admin or Member stays listed, greyed out, like one who left.

**Reviewer supersession — 2026-10-25 (#195, approved by Nikhil):** email-address (pending-invitation)
reviewers, which an admin could add before, are retired. Migration 0044 removes the ones saved so far
(test data) and the database accepts member reviewers only.

- A reviewer answers **Looks good** or **Raise a concern** with a reason. A concern clears only when that
  reviewer changes their answer or the Request is edited.
- Editing what the Request says (content, Goal, type, Project, labels) resets every answer and
  tells reviewers who had answered; priority does not. Before saving, the Edit dialog names the answers it
  clears ("Saving clears Daniel’s concern and 1 other answer. They’ll be told.", #280).
- Reviews never block pickup. Picking up with open concerns or unanswered reviews asks for confirmation
  (one combined confirmation for bulk pickup). After pickup the reviewer list is read-only; unanswered
  reviews read "No answer before pickup". A reviewer who leaves the workspace stays listed, greyed out,
  and their answer no longer counts.
- Notifications are in-app only: added → reviewer; answered → whoever added them; reset → reviewers who had answered.
- Request rows show a marker for open concerns. No separate "waiting on me" page.
- Before pickup, the requester or an admin deletes an unwanted Request for good, with its comments, files and
  reviews. After pickup a Request cannot be deleted: it ends with a measured result or closes without a
  result (Rolled back, Can't be measured, Other with a reason).

### 4.5 Define success and preserve expectations — Approved target

**2026-10-06 timing clarification:** the goal belongs in Request creation, including feature and
improvement submissions; it is not first collected after design or launch. The PM supplies the product
goal when involved in submission. The submitter remains accountable for its recording and follow-through;
being a named PM or having a PM profile label does not transfer closure ownership. Drafts may remain incomplete.
The compact form implements Metric or Verified result and a “Check in [X] days” interval, with an
optional unknown numeric baseline. Source/method is no longer requested at creation (2026-10-12);
existing source details remain preserved. The same snapshot is preserved through signed review and shown read-only
on saved detail. This bounded code is implemented and locally verified. Launch, actual-result
collection/closure remain target only; period totals are approved (2026-10-23, #151) and built on the integration branch, not yet shipped.

Every delivery commitment has **one primary success criterion**. Secondary metrics are optional. Capture
the initial expectation and complete the measurement contract before pickup:

| Item           | Contract                                                              |
| -------------- | --------------------------------------------------------------------- |
| Criterion      | Specific change or observable result expected.                        |
| Starting point | Baseline, or a justified alternative where a baseline does not apply. |
| Target         | Result that would meet expectations.                                  |
| Evidence       | Source and method for establishing the result.                        |
| Review window  | When and over what period the outcome is assessed.                    |
| Guardrails     | Relevant things that must not deteriorate, with acceptable limits.    |

A numeric business goal is not compulsory for every kind of work. A specific, verifiable acceptance
criterion with evidence is valid; “improve UX” is not. Use only relevant guardrails, not an arbitrary count.
During discovery, baseline unknown is valid. Before pickup, the Request needs a defensible measurement
approach. New capabilities may use an absolute target rather than a before/after baseline.
Existing evidence can be linked; no mandatory report or particular research/testing method is introduced.
An unknown baseline is explicit, not a fabricated zero or permission to omit the intended result. The
discovery/bug handling and creation validation need to preserve this distinction in the focused design.

Before pickup, a change is an edit, which resets every review. After pickup and before release, material
changes to problem, scope, audience, timing, success or guardrails use a linked replacement Request with its
own optional reviewers. The original creator
explicitly confirms the original as Superseded, a permanent exception excluded from measured-impact totals.
Its Open/In Progress/Done column is retained; it cannot advance or reopen. Minor prose corrections append
original wording, correction and reason beside the immutable snapshot. Routine exploration within the
planned scope does not need a replacement. After release, targets cannot be rewritten to match observed results. AI must not invent
targets, baselines or evidence; additional AI capability beyond Intake still requires separate authorization.

### 4.6 Assign and schedule — Current behaviour versus approved target

**Current implementation and confirmed target (2026-10-21):** an eligible member picks up an Open Request;
this assigns it to that person and moves it to In Progress. Pickup requires a complete measurement plan;
reviews never block it, and open concerns or unanswered reviews ask for confirmation (§4.4). Self-pickup
must not take an existing assignment from someone else. There is no separate Designer assignment, start
window or acknowledgement step, and profile labels do not become permissions. Hosted migration and real
multi-user staging acceptance remain release gates.

No automatic ranking, prioritization score or separate Roadmap screen is authorized.

### 4.7 Explore and converge — Approved target

Design work is exploratory and nonlinear. Lane must not require Sense / Frame / Diverge / Converge / Prove,
or any other fixed sequence.

The intended work model is artifact-led:

- Designers continue to explore in the tools appropriate to the work.
- Lane may reference research, flows, prototypes, designs, experiments, and decisions.
- Continuous manual narration is not required.
- Meaningful decisions can be recorded concisely with existing artifact links. AI-prepared snapshots remain
  a separately gated future capability; they are not required for this pipeline.
- The history records meaningful decisions, not performative activity.

Design, product and engineering remain involved throughout. Data contributors may help establish baselines,
instrumentation and interpretation without becoming a mandatory approver or new global role.
Material changes use the amendment rule (§4.5); routine design iteration does not create a follow-up Request.

### 4.8 Confirm complete build readiness — Approved target

Lane should show the connection between the problem, selected direction, and implementation without becoming
an engineering tracker. Source code, pull requests, deployment operations, and engineering task management
remain in their specialist systems unless a later integration is explicitly approved.

Before production implementation of the planned release, the person doing the work checks:

- Scope, exclusions and acceptance criteria are clear.
- Relevant flows, designs and edge states are available.
- Technical approach and dependencies are understood.
- Success criteria, guardrails and measurement responsibilities are defined.
- Timing is clear, and any open review concerns have been considered.

Completeness applies to the planned release, not every future capability. Prototypes and technical experiments
can occur during discovery. Use existing links, evidence and concise confirmations rather than
duplicating design or engineering documents. Irrelevant checks may be marked not applicable with a brief
explanation; a failed relevant check may not be relabelled not applicable. The checklist guides and never
blocks; nobody else signs off, and the person doing the work may ask reviewers for a second opinion.

### 4.9 Confirm release readiness and release — Approved target

Before the stated release:

- Planned scope is implemented and verified, with no unresolved release-blocking defects.
- Relevant accessibility, security, performance and regression checks are complete.
- Measurement/instrumentation works and has been verified.
- Audience, rollout, rollback/recovery and operational ownership are clear.
- The person releasing confirms readiness for that release; existing evidence supplies the check, not a
  new report. Like build readiness, it guides and never blocks.

Record what became available, to whom and when, the extent of rollout, supporting release evidence and known
limitations. A merged PR or deployment alone does not prove customer exposure. PM coordinates product launch
and follow-through, engineering owns deployment in its tools, and design checks the implemented experience.
Links do not imply automatic integrations or release automation. Partial-release representation and control
details must be resolved in the release increment's plan before implementation.

**Release date bounds, 2026-11-09 (#277, #235 item 8):** the release date can be no earlier than the day the work
was picked up (the day the Request was filed, for older work with no pickup time) and no later than today, both in
the person's own time zone. Pickup and today are stored as UTC days, so the server allows one day either side
(UTC pickup day minus one to UTC today plus one) and never refuses a valid local choice. A correction may keep the
date already saved.

### 4.10 Measure and close — Approved target

The Requester returns after delivery, records what happened, compares it with the original goal, and
closes the Request. The comparison belongs to the Request and workspace learning—not to a personal score.

**Confirmed 2026-10-06; wording 2026-10-22 (#127):** the Requester (the person who submitted the Request, or
whoever an admin handed it to) closes it, including when someone else did the work. Anyone working on the
Request may record, correct or void the release, so measurement is never held up waiting for the Requester. For ordinary measured closure, actual results, their evidence/source and the agreed
measurement period must be recorded first. A result below the goal is valid learning and may close;
exceeding the goal is not required. An overdue review remains outstanding rather than auto-closing.
An explicitly recorded exception under §5 may close without a measured number and stays outside measured
impact totals. Lane records and compares supplied measurements; automatic analytics collection or causal
verification is not implied and no integration is authorized here.

Compare the original expectation, actual result and guardrails using the agreed source/window; record relevant
limitations. Existing data or verification evidence is enough when it meets the criterion. Lane must not
require a retrospective essay or imply causal proof from a before/after change alone. New post-release work
uses the follow-up contract (§5), even while measurement of the original Request remains open.

---

## 5. Locked lifecycle contract

**2026-10-22 (#127):** a Request has one status line, the same in the list, board, peek and Request page:

`Open → In progress → Done → Measuring → Closed`

It is derived from the saved work status, the release and the closure; it is never stored. "Closed without a
result" is a form of Closed. Readiness checklists are guidance, not extra board columns, permission roles or
gates. The two lifecycles below are the saved facts the status line is read from.

### Work lifecycle

`Open → In progress → Done`

- **Open:** saved work not yet started; it may be awaiting reviews or capacity.
- **In progress:** active design, development, or delivery work.
- **Done:** active work has ended. Done does not mean the outcome has been measured or the Request has been
  fully closed.

Done may record a truthful completion reason:

- Released
- Cancelled
- Stopped
- Superseded
- Not launched

Eligible members pick up work and mark Done; guests may not. Picking up assigns and starts work (§4.6); the
only pickup check is a complete measurement plan.

### Outcome lifecycle

The saved release and closure facts behind Done → Measuring → Closed.

- **Done (no release yet):** no outcome measurement is currently underway.
- **Measuring:** a release is recorded; the delivery has entered its agreed observation window.
- **Closed:** the Requester has recorded a measured result, or closed without a result.

A Request may close with:

- Measured result
- Inconclusive result
- Measurement unavailable
- Not launched or cancelled
- Rolled back
- Superseded by another Request

Every non-measured closure requires a reason in plain language. The interface must not visually shame or
deprioritize exception outcomes.
**Reconfirmed 2026-10-06:** these exception outcomes are separate from measured results and excluded from
measured-impact totals; display their counts and reasons separately so period reporting does not hide them.
Measured results may be positive, neutral or negative; Closed never means successful by default. An unlaunched
or cancelled Request may close directly from Not started with its reason, without a fabricated Measuring step.

### Who closes — the Requester

- The Requester closes the Request (measured, or without a result) and adds closure corrections. Nobody else
  does, admins included.
- Any active non-guest member records, corrects or voids the release while the Request is Done or Measuring
  and not closed; guests never do, and nobody does after closure. Each change is attributed in history.
- Functional label does not grant closure permission.
- If the Requester leaves or loses access, a workspace Admin hands the Request to another active
  non-guest member, with a reason, at any point after pickup (including after closure). Before any release,
  the handover starts the release record with no release in it.
- Handover must be visible and attributable; it may not happen silently. The former Requester loses close
  rights at once.

### Closed is permanent; corrections are append-only — Confirmed 2026-09-28

A Closed Request cannot reopen. Preserve its closure snapshot, commitment, outcome and evidence. Factual
errors may receive an attributable append-only correction displayed beside the original; never silently
overwrite history. A typo or mistaken evidence link is not new product work and must not inflate follow-up
counts. **Specified 2026-10-21 (#60):** only the Requester adds corrections, each naming
the corrected part (actual, guardrails, evidence, observation period or exception reason) with a reason; they
appear beside the unchanged closure record.

### Amendments and follow-up Requests — Confirmed 2026-09-28

| Situation                                    | Treatment                                                                                                                                        |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Routine exploration within planned scope     | Continue the same Request; no branch or change form.                                                                                             |
| Change before pickup                         | Edit the Request; editing resets every review.                                                                                                   |
| Material change after pickup, before release | Create a linked replacement Request with its own optional reviewers; creator explicitly confirms the original as permanent Superseded exception. |
| New work after release or closure            | Create a linked follow-up Request; the predecessor is not reopened.                                                                              |

The user-facing action is **Create follow-up Request**, not a Git-style branch/merge workflow. A follow-up
links back to the original Request and references useful problem context, artifacts and outcomes; it states
what changed and why, and has its own Requester (whoever created it), reviewers and success criterion;
carried-over reviewers start unanswered. Its Requester closes it. Context can carry forward; review answers and outcome completion cannot.

The original remains Closed if closed, or keeps its outstanding measurement obligation if still Measuring.
When subsequent work changes the measured experience, record the effect on the earlier measurement and its
limitations; never silently attribute the same result independently to both Requests. Use truthful exception
closure if the earlier result is no longer interpretable.

Reasons such as new requirement, new evidence, defect or changed dependency/constraint explain the relationship.
Track amendments and follow-ups at Request level, not as personal blame or quality scores. Necessary learning
and preventable rework are not equivalent. No automatic classification, rankings or analytics dashboard is
authorized by recording this history. Exact relationship storage and UI remain implementation-plan decisions.

**Same problem links (#195 item 7, #218, 2026-10-25, on the integration branch):** Admins and Members link two
Requests as Same problem, at any status including Closed; the link lives in its own table (migration 0051), so
neither Request's record changes. A Request is in one group at most: linking to any Request in a group joins the
whole group, and linking two grouped Requests combines the groups. Removing a link takes only that Request out; a
group left with one Request ends. Each Request's history records who linked it (and with which Request) or took it
out, and when. Deleting an Open Request removes its membership. The Request page shows "Iterations of this
problem" after the journey: the group oldest first by filing time, each with its status, goal and result
(or its reason when Closed without a result), the Request being read highlighted with its number ("3rd
iteration"). The number is worked out from creation order when read, never stored. Follow-ups keep their link and
their own list in the journey, can't be removed, and are not iterations unless also linked as Same problem. The
Outcome report shows each grouped Request's iteration note, linking to the group. Request list rows are unchanged.
Guests see no links; Viewers see all and change none.

---

## 6. Request information architecture

The current Request detail remains the shipped authority. The following future organization is an approved
concept for Paper exploration, not a route or schema instruction:

### Overview

- Confirmed problem frame.
- Creator, assignee, and lifecycle.
- Reviewers, their answers and open concerns.
- Affected audience and evidence.
- Expected-impact summary implemented locally in existing detail; local checks passed. Actual-result
  collection and comparison remain target only.

### Work

- Referenced research and design artifacts.
- Meaningful, human-confirmed decision snapshots.
- Open questions and relevant evidence without a mandatory diary.

### Build

- Selected direction and implementation context.
- References to external engineering work and release evidence when explicitly supported.
- No duplicate issue tracker or source-control system.

### Outcome

- Original goal.
- Measurement window and source.
- Actual result or truthful exception.
- Comparison and concise Request-level learning.
- Close action for the Requester only.
- Closed snapshot, attributable corrections and follow-up links when implemented.

These labels are information views, not a new lifecycle, permission model, or mandatory process.

---

## 7. Large features and customer journeys

The proposed unit of work is one independently measurable product bet per Request. A complete customer
journey may remain one Request only when it has one primary problem, one creator, one release decision, and
one outcome contract.

When different journey moments have independent problems, releases, or success measures, they should become
separate Requests. Lane must not introduce initiatives, epics, or a project hierarchy merely to contain them.

**2026-10-05 exception:** the explicitly approved flat Projects in §4.1 group Requests by ongoing work area.
They currently add no initiative/epic hierarchy, project lifecycle or outcome rollup. The 2026-10-06 target
adds product/Project-level period summaries (§9); it does not authorize a hierarchy or new Project route.

**2026-10-24:** superseded. Journeys stay in design tools; Lane links to them and keeps no journey record
(`docs/product-vision-spec.md`). The note below is history.

**2026-10-06 foundation:** Lane must be the shared product/journey record, showing how Requests and their
decisions/results relate to the experience people use. The current journey and its change history must be
distinguishable. Decide whether the authoritative journey is maintained in Lane or referenced through a
versioned external artifact, and how Requests attach to its steps, before creating new storage or screens.
Do not claim the present Project picker or flat Request list already provides this capability.

**Resolved 2026-09-28:** follow-ups have an explicit predecessor link and fresh commitments (§5). This does
not authorize an initiative/epic hierarchy or a general-purpose relationship graph.

Still unresolved for independently scoped planning:

- The final unit-of-work boundary for large journeys and whether additional non-follow-up relationships help.
- How a journey-level artifact is referenced without creating a new Docs or Initiatives product.
- How to prevent fragmentation without turning Lane into a project-management hierarchy.

---

## 8. Agentic design-operations contract

### Approved principles

Future agents may assist with bounded procedural work such as:

- Organizing supplied context.
- Structuring research material.
- Identifying missing evidence, unanswered questions, and edge cases.
- Preparing a draft decision snapshot.
- Checking work against an approved design system.
- Suggesting an existing design-system component or flagging a genuine gap.

### Required safeguards

- Every input used is inspectable.
- Every output is reviewable, editable, and rejectable.
- The responsible human remains visible.
- No agent changes lifecycle, goal, ownership, or closure without explicit confirmation.
- No agent invents research findings, metrics, customer evidence, or certainty.
- No hidden background automation, cron workflow, or external side effect is implied.
- Agent activity may be audited for safety and reliability but never used to surveil people.

### Unresolved before any agent build

- The first bounded task worth automating after Intake.
- The minimum company and design-system context required.
- How source provenance is displayed.
- What constitutes acceptable agent quality and failure.
- Which action requires confirmation at each boundary.
- The validation evidence required before expanding autonomy.

---

## 9. Learning without surveillance

**Confirmed target — 2026-10-06:** Lane shows the goal versus the actual result for each Request and cumulative
quarterly/yearly product outcomes. This is a foundation, not an optional generic analytics idea. Learning
is attached to Requests and shared product results; no person-level effectiveness score is authorized.

Reporting requirements for the bounded design:

- Derive reports from the same Request expectations, releases and outcomes; no second reporting form.
- Preserve the submitted goal and each agreed revision. Never rewrite a goal after seeing results.
- Compare the same metric definition, unit, audience and measurement window. Keep absolute change,
  percentage-point change and relative percent change distinguishable.
- Aggregate only compatible, non-overlapping results. Do not add different metrics, percentages or the
  same shared result attributed independently to several Requests into one invented total-impact score.
- Show measured results, still-due/not-yet-measured work and exception outcomes distinctly. Exclude
  exceptions from measured-impact totals without excluding them from the report's coverage.
- Show evidence, limitations and related Requests when contributions cannot be isolated. A before/after
  change alone is not proof that a specific Request caused it.
- **Quarter/year basis, approved 2026-10-23 (GitHub #151):** totals group by the release date (UTC), and a Request
  with no release date is never counted in any period. A total is made only where metric, unit, audience and window
  match exactly. Percentages are never summed, and Verified results are counted as good or bad, never summed.
  Operational work and closed-without-result Requests are never in a total. A shared result is counted once.
  Built on the integration branch; not yet shipped.
  **Metrics library match, approved 2026-10-25 (#195, #201):** "metric and unit match exactly" now means the same
  resolved Metric definition (a merged one counts as the one it was merged into; an archived one still counts), with the
  same audience (platform included) and window; the unit comes from the definition. Two definitions with the same name
  never add up. Totals and the Impact page show each definition's current name, and workspace search finds Requests by
  their definition names. Pass/fail checks and any metric the library can't place keep a line per saved name and unit,
  never shared with a definition's. This closes the name-text risk recorded in #151. Integration branch only.
  **Outcome report, approved 2026-10-25 (#195, #208):** the Impact page has two tabs, My work (unchanged) and Outcome
  report; By project and Whole org are merged into the report. The report covers one month, quarter or year (the
  current quarter until another is picked), lists only work Released in it by UTC release date, and shows an "up to
  date as of" date, At a glance counts (shipped, measured, still due, closed without a result), totals for quarters
  and years only (never months), a section per current Project then "No Project" with each Request's problem,
  goal, result with guardrails or result due date, latest Corrections marked "corrected" and Follow-ups, and
  Closed without a result by reason. Released operational work is listed with its reason. Work never Released is in
  no period, except work closed without a result before release (below). Everyone except Guests sees it; nobody is
  named, grouped or ranked. Integration branch only.
  **Corrections count in totals, decided 2026-10-26 (review of #195; supersedes "Totals use values as recorded at
  closing; Corrections are shown, not summed"):** when a result is corrected after closing, quarter/year totals and
  the Outcome report use the corrected value, marked "corrected"; the original stays visible on the Request. A
  Correction of the actual result therefore records a structured value beside its text (a number for a numeric metric,
  passed or not for a Pass/fail check; migration 0053). Older text-only Corrections keep counting the closing value.
  Corrections stay protected and append-only.
  **Closed without a result before any Release, decided 2026-10-26:** it appears in the Outcome report under "Closed
  without a result" (and its At a glance count) in the period it was closed (UTC). It is never counted as shipped or
  in any total.
  **No release for No measurable impact, decided 2026-11-12 (#309):** a Request whose Goal is No measurable impact
  has no measurement window, so Record release isn't offered (the Done step says why) and the server refuses to record
  or correct one. Mark Done asks no "Is it live?" for it and keeps the toast's Undo. Its Requester closes it as Closed
  without a result, "Can’t be measured" chosen and the Goal's reason shown, so it appears under "Closed without a
  result" as above. Releasing operational work without a window stays an open decision (it needs a migration).
  Integration branch only.
  **What we learned, Quarter note and printing, approved 2026-10-25 (#195, #209):** both closing forms (with a
  measured result, and Closed without a result) have an optional one-line What we learned box (up to 280 characters),
  stored with the closure (migration 0043). After closing it changes only by a Correction ("What we learned"); the
  Request page keeps the original beside the Correction, and the report shows the latest wording marked "corrected".
  A Quarter note is plain text (web addresses become links, up to 4,000 characters), one per workspace per quarter
  (`quarter_notes`), written or edited by Admins only (the server refuses everyone else) at any time once the quarter
  has begun; saving it empty removes it, and an edit over someone else's newer one is refused. It shows its last
  editor and edit time at the end of a quarter's report; a year shows all four quarters, a month none. Print and save
  as PDF print the report alone, light on paper, with its title, period and as-of date; there is no public link and no
  export file. Integration branch only.
- Support team learning from positive, neutral and negative outcomes; beating easy forecasts is not a
  valid standalone effectiveness score. Existing privacy/access boundaries apply to summaries too.

Other candidate signals, still requiring separate approval:

- Distribution of measured, inconclusive, unavailable, and not-launched outcomes.
- Recurring problem themes.
- Time spent by a Request in broad lifecycle states only when it cannot be used to rank people.

Permanently prohibited:

- Accuracy, speed, throughput, or effectiveness scores per person.
- PM, designer, or developer comparisons.
- Individual cycle-time rankings.
- Activity, presence, keystroke, or “last active” monitoring.
- Manager-facing views that expose an individual's behavioural history as performance evidence.

> **2026-10-23 amendment (GitHub #151, approved by Nikhil):** teammate lists and manager views of an individual's
> Requests and results are approved ("I need teammate lists and manager views."). They show no per-person totals,
> scores or rankings, and they remain guest-excluded. The prohibition above keeps what it protects: no per-person
> scores, rankings, hit rates, averages or totals.

The phrase “designer effectiveness” or “PM effectiveness” must be interpreted as the effectiveness of the
supported process and resulting product decisions, never an employee score.
The confirmed amendment/follow-up record supports accountability for decisions; counts alone must never be
presented as evidence of an individual's performance or used to rank PMs, Designers or Developers.

---

## 10. Functional requirements for the current Requests scope

### Authentication and onboarding

- Email confirmation returns the person to the correct Lane environment and continuation point.
- Authentication failures expose a recoverable, specific state.
- **Approved 2026-09-24:** sign up → create or join a workspace → choose a PM / Designer / Developer
  functional label → enter Requests. The label remains editable and grants no permissions.
- **Accounts on Better Auth (#333 and #346; increment 5, #383; in production since 2026-12-04):** people sign in with a
  password, an emailed code or Google, on Lane's own forms. Signing up confirms the email with a code, and that
  confirmation signs the person in. A password reset emails a code, signs the person in and signs out their other
  devices. Sessions last 7 days and are refreshed while in use. Settings → Profile has the person's name, password,
  Google connection and their own signed-in devices; the email is read-only there (`DEFERRED.md`).
- After sign-in Lane opens the workspace the person last used, else their oldest remaining one. **Membership
  required:** a session with no workspace cannot access Requests or save Lane's onboarding label, and lands on
  `/onboarding`, which lists the pending invitations for the person's verified email and offers to create a
  workspace. Anyone can create a workspace, with no limit; its creator is its Admin.
- The role step follows a person's first workspace, created or joined. Someone who closes it stays Designer and
  changes it in Settings → Profile. Lane adds no invite step after creating a workspace.
- `/invite/[id]` opens an invitation, signed in or out. Invitation acceptance handles signed-out, wrong-account,
  expired, revoked, accepted, and workspace-limit branches.
- **First run (#195 item 6, #217, 2026-10-25, on the integration branch):** after the onboarding above, the
  workspace's first person (its creator) gets a first-run guide on the Requests list (the empty workspace's
  welcome) and on New Request: one step at a time it explains the problem framing, a goal from the Metrics
  library, Reviewers, the Free Requests left, and Release and Result due (Lane brings them back when the result is
  due), then files a first real Request; a composer opened from the guide explains each part as it goes. An Admin
  can invite teammates from it as Reviewers (Members) or Viewers, through Lane's Members action (this supersedes the
  "no invite step" line above for the first run only). People who join later get a short first run that shows their Inbox. Anyone can
  skip it and find it again under "First-run guide" in the account menu. Progress (steps read, skipped, finished) is
  kept per person per workspace (`first_run_progress`, migration 0050) and the guide reopens at the step the person
  left on: going Back marks that step and the ones after it unread (#276, A220, decided 2026-11-08; no migration).
  No demo workspace or sample data is created.
  A creator who had already filed a Request before this shipped starts with the guide finished.

### Requests and Intake

- A solution-shaped Intake cannot be saved without a confirmed problem reframe.
- Gate timeout and failure preserve the person's input and provide recovery.
- Attachments remain private and workspace-scoped.
- The board provides empty, loading, populated, filtered, and failure states.
- Request detail provides Open, In Progress, Done, loading, forbidden, and not-found states.
- Comments expose empty, posting, posted, and failed states without duplicate feedback.
- **Saved views (#195 item 8, #219, 2026-10-25, on the integration branch):** anyone in the workspace, Viewers and
  Guests included, saves the Requests list's current filters (status view, Project and title filter; the title filter
  joined in Build 4, #270, per #240 decision 11) under a name from the list's page strip ("Save view"). Their views are listed under "Your views" in the
  sidebar; opening one applies its filters through the normal list, so it never shows more than the person may see
  (a Guest's view still shows only their own Requests, and a saved Project must be one they can see). While a view
  is open the list is titled with its name and offers "Save changes to view" once its filters change, "Save as new
  view", "Rename view" and "Delete view". Views are personal (migration 0052, `saved_views`: owner, workspace, name,
  filters): only the owner sees or changes them, names are unique per person ignoring case, and nothing is shared
  or published. Workspace search text, ordering, grouping and columns are not saved. Saving, renaming and deleting
  a view show at once, in the list and in "Your views", and go back with a message if the server refuses (#276).

### Membership and notifications

- Workspace admin/member/guest/viewer permissions are distinct from functional labels.
- Better Auth holds invitations and membership in Lane's Postgres (§2); Lane emails each invitation (#333; increment 5,
  in production since 2026-12-04). An invitation is bound to its email and expires after 7 days; only a signed-in person
  whose verified email matches can accept it. An address with a pending invitation can't be invited again: an Admin
  revokes the pending one, then invites the address again. A workspace holds at most 100 people and 100 pending invitations.
- Lane must recover routing/authorization failures without a second set of invitation tokens or a parallel mailer.
- Older local-invite copy-link behaviour is historical, not a current requirement.
- In-app notifications support the shipped Request loop without a subscriber/watch-all-activity system.
- **Inbox (#195 item 2, #204, 2026-10-25, on the integration branch):** "Inbox" replaces "Notifications" in all copy.
  The bell's popover is replaced by the `/inbox` page: the list on the left and the existing Request preview beside it
  (below 1280px, on phones and on touch screens the Request's page opens instead). One read model (`src/lib/inbox-read-model.ts`) decides what it
  holds. For-your-information items are the stored notifications for picked up, Done, comments, Looks good and invite
  accepted; they clear when read (opening one reads it), and Mark all read clears everything. An item read during a
  visit stays in place, read, until the next visit. Guests see only items about their own submissions. The bell stays
  in the sidebar and leads to the Inbox. Comments notify the people on the Request as before, with no @mentions.
  Review asks, Concerns and resets are not For your information.
- **Needs you (#195 item 2, #205, 2026-10-25, on the integration branch):** the Inbox lists what needs the person
  above For your information, and the bell counts only these ("Inbox, 2 need you"). They are worked out from Request
  state at read time and never stored, so each clears itself and none repeats:
  - a review waiting on you, while the Request is Open and you haven't answered (an edit that resets answers asks again);
  - an open Concern on your Request, while it is Open; it clears when you edit (which resets the answer), the
    Reviewer changes their answer, or the work is picked up;
  - one "Record the release" exactly 3 days after Done (3 days after the latest void if a Release was voided),
    until the Release is recorded or the Request is closed;
  - one Result due from the measurement due date (UTC), until the Request is Closed.
    "Your Request" means you are its current Requester, so a handover moves these items to the new Requester and out
    of the former one's Inbox. Record the release now goes to the Requester, not whoever picked the work up. Only
    Admins and Members get Needs-you items; Guests and Viewers get none. The repeated
    reminders (#127: due soon, weekly overdue, weekly release reminder) are retired with the stored reminder types,
    and the reminder writer that ran when the bell was checked is removed: checking the bell writes nothing
    (migration 0040 deletes the stored reminder rows and refuses those types).
- **Inbox delivery (#195 item 2, #206, 2026-10-25, on the integration branch):** Needs-you items reach people outside
  Lane, one plain-text email per item with one link to the Request, never bundled, each at most once (the delivery
  log, migration 0041, holds each person's item once). A review asked (on a Request, at Intake, carried to a
  follow-up, or asked again by an edit that resets answers) and a Concern raised are sent right after the action; an
  item that has already cleared is never sent. Record the release and Result due are sent by the one daily job
  (`GET /api/inbox/daily`); running it twice sends nothing twice. Each Admin and Member chooses per workspace in
  Settings → Inbox delivery: Email (the default) or Off; Slack DM is offered once Slack is connected (#207). Off holds
  everything except Result due. For-your-information items are never emailed; Guests and Viewers get no Needs-you
  email. The email service is Resend. **Nothing is sent until Nikhil switches it on:** while `LANE_EMAIL_DELIVERY`
  is not `1` the messenger is a recording stand-in and the log records "would send"; while `CRON_SECRET` is unset
  the daily job refuses every call, and its `vercel.json` cron entry is added only in the change that switches
  email on. Items logged as "would send" before the switch are not sent again afterwards.
- **Slack DM (#195 item 2, #207, 2026-10-25, on the integration branch):** an Admin connects Slack once per workspace
  in Settings → Slack, through Slack's standard install flow, and can disconnect it; Members and Guests can't. The
  bot token is stored encrypted (migration 0042, `slack_connections`). While Slack is connected, each Admin and
  Member can choose Slack DM in Settings → Inbox delivery and gets one DM per Needs-you item, with one link to the
  Request; Result due goes by Slack DM to people who chose it. When Slack is disconnected, or Slack can't find the
  person by their Lane email address, those items go by Email; the saved Slack DM choice is kept, so it applies
  again if Slack is reconnected. **Nothing reaches Slack until Nikhil approves the Slack app** (build plan, "The
  Slack app") and sets `LANE_SLACK_DELIVERY`: until then Settings → Slack says Slack isn't available, there is no
  connect button and nobody can choose Slack DM.

### Free Requests (#195 item 5, #213, 2026-10-25, on the integration branch)

- Each new workspace gets 4 Free Requests with the whole product, any number of people and no time limit. Every
  Request created counts, deleted ones included; a follow-up Request counts; a Guest submission counts once a
  Member takes it on, not when it is filed. The database keeps the count (migration 0046), so no path skips it.
- The allowance belongs to the company email domain of the workspace's creator; for a personal email domain
  (Gmail, Outlook, iCloud and the like) it belongs to that one address (read without `+tags`, and for Gmail without
  dots). **Shared, decided 2026-10-26 (review of #195; supersedes "a later one gets none"):** every workspace with
  the same company domain shares its 4, so a second one gets whatever is left (the first used 1: the second gets 3);
  once all 4 are used, the second is told they were already used by another workspace. A personal address's 4 are
  likewise shared only by that person's workspaces. Filing the last one locks the shared allowance, so two workspaces
  can't both take it. A workspace's allowance is decided once, when Lane first sees the workspace
  (or, for workspaces Lane saw before 0046, when an Admin opens Billing or someone files while billing is enforced);
  if Lane can't find the creator it stays undecided and the workspace keeps its 4.
- Once they are used and there is no paid plan (or the plan lapsed), creating a new Request, a follow-up, or taking
  on a Guest submission is refused with the reason and "An Admin needs to pay"; a Guest can still file. Nothing
  else is blocked: everything filed keeps moving, releasing, closing and getting reminders, and nothing is deleted.
  The refusal comes before the AI review and again, under the workspace lock, when saving.
- Settings → Billing (Admins only) shows Free Requests left and why there are none. **All enforcement sits behind
  `LANE_BILLING_ENFORCED`, off by default:** while it is not `1`, Free Requests are counted and shown but no
  workspace is ever blocked, and Billing says Lane isn't charging yet. Switching enforcement on waits for Nikhil's
  approval (below).

### Paying for Lane (#195 item 5, #214, 2026-10-25, on the integration branch)

- One plan with all of Lane, priced per paid seat (Admins and Members, at least 3; Guests and Viewers are free).
  Settings → Billing shows yearly first, $30 per seat per month billed yearly, with monthly beside it at $36, and
  Enterprise as "Talk to us" (an email to Lane's support address). These prices are a starting point, checked again
  at launch.
- An Admin pays by card on the payment provider's hosted checkout page (Stripe Checkout) and comes back to Billing.
  The provider tells Lane by a signed event (`POST /api/billing/webhook`); only then is the workspace paying, and a
  paying workspace creates Requests beyond its Free Requests. Nobody but an Admin can start a checkout.
- **Founding discount:** the first 50 workspaces to pay get 40% off for two years from their first payment, shown
  against the list price. A workspace holds one of the 50 places while its checkout is open (up to 3 days after the
  page closes, so a late event from the provider still finds it) and for good once it pays with it; the database
  refuses a 51st. A founding workspace that pays again later gets only what is left of its two years.
- **Nothing can be paid until billing is switched on:** checkout is offered only while `LANE_BILLING_ENFORCED` is `1`
  and the Stripe names are set (`.env.example`). Until then Billing shows the prices and says Lane isn't charging yet,
  or that paying by card isn't available yet. Before switching on: ask about 10 target teams what they'd pay, move to
  Supabase Pro and Vercel Pro, and approve Stripe as an external service (`DEFERRED.md`).
- **Seats are counted, never by hand (#215, on the integration branch):** paid seats are the workspace's Admins and
  Members in its member list (§2), at least 3; Guests and Viewers are free. Billing keeps no list of its own, only the
  number the provider bills. A paying workspace's seats follow the member list: after every role change or removal in
  Settings → Members, and from page views at most every 10 minutes (so an accepted invitation or someone who left
  reaches the bill). An added seat is
  charged part-month from that day, straight away (for a yearly plan, the rest of the year); a removed seat, or a
  Member made a Viewer, lowers the next bill and nothing is refunded now. While `LANE_BILLING_ENFORCED` is `1`, an
  Admin confirms "This adds a paid seat" before inviting a Member or Admin or making a Guest or Viewer one, and the
  server refuses it without that confirmation; with the switch off nothing is asked and no seats are followed.

### Billing settings and lapsed plans (#195 item 5, #216, 2026-10-25, on the integration branch)

- Settings → Billing (Admins only; nobody else has the section) shows the plan, the paid seats (Admins and Members
  on the live roster, at least 3), the next bill, the Free Requests left and the latest 12 invoices, each opening on
  the payment provider's own page. Seats, next bill and invoices load after the page, so the provider never holds it up;
  if the provider can't be read, Billing says so and still shows the seats.
- An Admin changes the billing period, updates the card or cancels on the provider's hosted pages (Stripe's customer
  portal) and comes back to Billing. These are offered whenever there is a payment provider, even while billing
  enforcement is off, so a workspace that pays can always change or stop paying. A cancelled plan keeps paying until
  the end of its period; Billing shows the day it ends and offers to keep it.
- The provider tells Lane when the plan changes (signed subscription events at `POST /api/billing/webhook`). Unpaid or
  paused: the plan lapses and the Admin pays what's due by updating the card (no second checkout, which would bill
  twice). Cancelled for good: the plan lapses and paying again is a new checkout. A change older than the last one
  recorded, or for a plan the workspace no longer pays with, changes nothing. A payment still being retried keeps the
  plan paying.
- **A lapsed plan never holds the record hostage:** everything filed keeps working (picking up, comments, Done,
  releasing, closing) and Result due reminders still go out; nothing is deleted. Only creating new Requests waits for
  payment: new Requests, follow-ups and taking on a Guest submission (a Guest can still file). As with Free Requests,
  this is enforced only while `LANE_BILLING_ENFORCED` is `1`.

### Profile and theme

- Functional label changes do not change permissions.
- Theme offers System, Light, and Dark.
- Theme preference is browser-local under current scope.
- Night Studio is independently authored rather than mechanically inverted.

---

## 11. Enterprise-grade quality requirements

Enterprise-grade means trustworthy operation, not maximum feature count.

### Security and privacy

- Strict tenant isolation for every read, write, attachment, invite, and notification.
- Session-derived identity for every protected action.
- Least-privilege membership controls.
- No secrets in client code, logs, screenshots, commits, or chat.
- Safe handling of untrusted links, files, AI input, and output.

### Data and operations

- Migrations are canonical and run on Lane Staging before production.
- A verified manual export precedes every migration until managed backups exist.
- Failures are observable and recoverable without exposing sensitive details.
- Production and staging remain separate Supabase and Vercel projects.
- Vercel and Supabase must be upgraded before the first payment under the recorded pilot decision.

### Accessibility and interaction

- WCAG 2.2 AA is the floor.
- Every action is keyboard operable with a visible focus state.
- Colour is never the only state carrier.
- Loading, empty, success, error, forbidden, and disabled states are deliberately specified.
- Mobile behaviour preserves complete tasks, not merely scaled desktop layouts.
- Reduced-motion preferences are honored.

### Performance and resilience

- Common interactions provide immediate acknowledgement and prevent accidental duplicate submission.
- Lists fail gracefully at current caps and add pagination only at the recorded trigger.
- External service failure preserves valid local work wherever possible.
- User input survives recoverable network and AI-gate failures.

---

## 12. Frontend and design-system requirements

Arc UI is Lane's sole product design authority for layout, components, theme, typography, motion and
interaction patterns. `DESIGN.md` and the official Arc/Arc Pro skills define the visual implementation.
`REQUIREMENTS.md` remains the authority for Lane's product behavior and scope. Marketing is separate.

For every material frontend increment:

1. Inspect the actual Arc registry or licensed MCP source and its documented props.
2. Read the matching local `src/components/arc` source and the Lane behavior it wraps.
3. Specify the journey and relevant states in Codex/Storybook, including light and dark modes and meaningful breakpoints.
4. Compose Arc components with Lane actions, data and permissions; document any adaptation.
5. Verify keyboard, focus, accessible names, responsive behaviour, motion and relevant states.

Storybook is a reviewable local preview. Editing it does not update staging or production; only reviewed,
implemented, tested and deployed code changes the hosted product.

---

## 13. Delivery and validation model

### Permanent delivery rule

Ship one user-touchable, independently testable increment at a time. Each increment must be explainable by
Nikhil in plain English before it is considered complete.

### Increment workflow

1. Confirm the user problem and validation signal.
2. Update this requirement contract or a focused subsystem specification.
3. Resolve every product decision required by that increment.
4. Audit Arc source and local behavior; create Codex/Storybook states when material UI is involved.
5. Write a focused implementation plan with tests and exact file boundaries.
6. Implement test-first.
7. Verify locally and on Lane Staging.
8. Have Nikhil perform the user journey in plain language.
9. Obtain release approval and promote the verified increment to production.
10. Record what was learned before selecting the next increment.

### Validation gates

1. **Operational readiness:** authentication, isolation, recovery, deployment, and staging are trustworthy.
2. **Intake value:** real teams repeatedly use the gate and prefer the resulting problem frames.
3. **Requests workflow value:** the board becomes part of real work rather than a duplicate tracker.
4. **Review value:** teams ask reviewers when it helps, and concerns reach the person picking up without
   redundant documents or a blocking gate.
5. **Next-problem evidence:** observed usage informs the next bounded increment of the confirmed pipeline.
6. **Outcome-learning validation:** teams return to record outcomes or truthful exceptions and find the comparison useful.
7. **Agent validation:** a separately approved bounded agent task saves effort without reducing human control.

Dates and enthusiasm do not advance gates. Evidence does.

---

## 14. Subsystem planning boundaries

The confirmed pipeline is not one implementation plan. Operational release gates remain prerequisites to
production. Goal creation/review/detail is implemented and locally verified.
**Optional reviewers** (2026-10-21, migration `0031`) replaced the bounded #58 trio alignment: reviewers,
Looks good / Raise a concern answers, reset on edit and a pickup confirmation, with no progression guard.

Later contract slices are scoped separately: the full success/evidence contract, nonlinear artifact context,
build/release readiness checklists, measurement and creator-owned closure, immutable history/corrections and
follow-ups. Closure must not ship without its truthful exceptions and no-reopen/follow-up recovery contract.
The order of later releases is chosen from dependencies and observed use; it is not a dated delivery promise.
Workspace analytics and agentic operations remain separate, unselected hypotheses.

Only one subsystem may enter implementation at a time. Later plans consume the verified contract produced by
earlier increments; they must not pre-build speculative infrastructure. **2026-10-10:** this rule is waived
for Phase 1 (the speed foundation) of the MVP launch plan only; the Phase 2 page migrations return to one
increment at a time.

---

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
- No individual performance scoring or surveillance.
- Arc registry/MCP source → local Arc composition → Storybook → implementation → verification is the product frontend workflow.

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
