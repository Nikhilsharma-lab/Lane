# Product scope and authority (§3)

Part of `REQUIREMENTS.md`, which lists every part. Its scope rule applies here: only **Approved — current** is build authority.

## 3. Product scope and authority

### Approved — current implementation scope

The current implementation is the Requests loop. This inventory is not a production-readiness claim. Production
moved from Clerk to Better Auth on 2026-12-04 and passed its smoke test that day; Clerk was retired on 2026-12-09,
which ended the Clerk rollback. The release evidence is in `docs/operations/better-auth-cutover.md` and its
cutover log, #420.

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
Members and Admins see them in the goal's metric popup, below the workspace's own metrics, and in Settings → Metrics (each
with its own Add since 2026-12-12, below). Picking one asks one question, suggests a name the person can change, and saves
an ordinary Metric definition through the library's add path; if an active definition has that name, Lane offers it
instead (Settings refuses it, as its other add does). Viewers and Guests are offered none.
This replaces the seven starter metrics (Conversion rate, Action count and others) that Lane filled on a workspace's first
read from #196: nothing writes a starter any more. In existing workspaces migration 0060 archived each starter that no
Request's goal or guardrail used and nobody had renamed, with a history entry saying Lane archived it. Starters in use, or
renamed, stay as they are for their Admins to archive or merge, and every starter row keeps its `starter_key`.
Inline add (#199) supersedes the 2026-10-20 inline "Create metric" with no name or unit form: when the picker finds no
metric with the typed name, Admins (Members too until 2026-12-12) add one from the picker with a name and a unit only. It is
added to the library with a history entry and selected on the main metric or guardrail. An active definition with that name
is offered instead. Members, Viewers and Guests can't.
**Standard metrics and Custom metrics — 2026-12-12 (approved by Nikhil; reverses parts of #195, #197, #199, #523 and
#531):** Settings → Metrics has two sections only. **Standard metrics** ("Add one to use it on Requests.") lists the seven
Standard metrics as a read-only reference, each name with its line; Members and Admins get an Add on each row, which asks
that Standard metric's questions and saves an ordinary Metric definition, recording nothing of which Standard metric it came
from; Viewers see the rows with no Add. **Custom metrics** ("Metrics your workspace has added. Pick them on any Request.", reworded in #592) lists the workspace's own active
Metric definitions as before (name to its page, unit, how it's counted, "Add how it's counted" for Members and Admins, View
source). Only Admins create their own metrics ("Add metric", straight to "Describe your own"), in Settings and in the metric
popup ("Add 'X'"); the server refuses a Member's, and builds a Standard metric's definition from its answers, so a Member
can save only what a Standard metric's questions make. Members keep editing names and how a metric is counted; Admins keep
archive, restore and merge. Archived metrics are Admins' only: "Show archived" at the bottom of Custom metrics adds them
under the rest (`?show=archived`), and "Hide archived" takes them away; it replaces the Active and Archived filter. The
per-person Standard metric switches (#531) are gone, from the page and from the popup, which lists all seven to Members and
Admins; their table stays, unread (DEFERRED.md, STANDARD METRIC SWITCHES TABLE). Each definition's page is unchanged.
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
