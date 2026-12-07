# Phase-0 UX Skeleton — journeys & screens

The structural layer for Lane's journeys and screens. `DESIGN.md` supplies the Arc UI visual authority;
this document records product structure and states. Parts A/B describe the existing Phase-0 foundation and Requests scope, not a new
deployment verification. Part C records the approved 2026-09-28 target journey; only the bounded Expected
impact creation/review/detail addition is now implemented and locally verified.

---

## Part A — End-to-end journeys

The pieces assembled into the paths a real person walks.

**J1 · New user → first workspace**
Clerk sign up → verify email → Clerk create/join workspace → activate organization → onboarding:
functional label (PM/Designer/Developer) → land on empty Requests board.

**Decision 2026-09-24:** Clerk Organizations uses **Membership required**. Clerk handles the pending
`choose-organization` task in its authentication flow. Interrupted setup resumes through `/login`;
organization-less or pending sessions cannot enter Requests or save a Lane functional label.

**J2 · Invited user → joins a workspace**
Open Clerk invitation → sign in or sign up with the invited address → Clerk activates the organization
membership → onboarding functional label if missing → land on the shared board. Clerk owns mismatch,
expired, revoked, and already-member outcomes.

**J3 · Submit a request (the gate — the differentiator)**
Requests → New Request composer → title/description, Expected impact and optional Project, Request type, link/files →
Review Request → preparing review → human review → Create Request → save → upload any files → success.
Problem submissions retain the original Request; solution/hybrid submissions show an editable AI-suggested
problem and preserve the original ask. Every branch requires Create Request. Contextual creation closes
the composer, refreshes the originating view and offers Open Request in a toast; direct `/intake` creation
opens the saved detail. A file-upload failure happens after the Request is saved and has its own recovery.

**J4 · Work a request → Done**
Board → click a request → detail → Pick up (→ In Progress, assigned to me) → … → Mark Done (→ Done). Board
reflects each move.

**J5 · Discuss a request**
Detail → add a comment → appears in thread with name + time.

**J6 · Invite a teammate**
Settings → Members → Clerk Organization Profile → invite by email as Admin or Member → Clerk sends and
tracks the invitation. Resend, revoke, membership changes, and role changes stay inside Clerk.

**J7 · Change your role label**
Settings → Profile → role dropdown → persists; board/actions unchanged (label ≠ permission).

**J8 · Invited Guest submits a request** _(implemented; paid Clerk role required in production)_
Clerk `org:guest` invite → join as guest → sees only a "my requests" view → submit (through the gate) →
sees own request + status. No full board, pickup, or Members access.

---

## Part B — Screen inventory & states

**Source-refreshed 2026-10-06.** There are **10 Lane page routes** plus the separate marketing homepage.
`/auth/callback` is a transition endpoint. Review, upload recovery, menus and Clerk steps are connected
states, not additional Lane routes. The checklist below is the review coverage, not a claim that every
state has passed usability or hosted verification. Clerk-owned options depend on provider configuration.

**Current position:** the compact New Request composer is implemented, locally verified and accepted as
the input foundation. Expected impact (Metric or Verified result) now extends creation, signed review and
saved detail locally; local checks passed. Named trio agreement, launch, actual-result closure and
period totals remain target only. Part B maps current code; Part C maps the required target. Do not mistake
current instant pickup/Done for the target's agreement/closure.
Earlier signup/onboarding work remains on the full-journey checklist; it is not silently marked accepted.

The checklist moved to two files: B1–B2 (first entry, creating the first Request) in `docs/ux-skeleton/first-entry-and-creation.md`, and B3–B4 (finding, working and discussing Requests; settings and returning-user branches) in `docs/ux-skeleton/work-and-supporting-branches.md`. Screen-state rows are added and updated in the part that holds their B section; journeys, the target and the checks applied to every row stay here.

**Applied to every relevant row:** desktop/light and phone/dark; keyboard and focus; accessible labels
and feedback; long/empty content and zoom; reload/back/deep link; current member/admin/guest access;
session or workspace changes; pending/error/retry without lost or duplicated data. Mark user acceptance,
local verification and hosted release evidence separately. This inventory does not declare production ready.

---

## Part C — Approved target journey (2026-09-28; clarified 2026-10-06; not fully implemented)

The canonical rules are in `REQUIREMENTS.md` §§4–7. These are journey moments inside the Requests product,
not approval for new routes, board columns, schema, or a separate Roadmap application.

1. **Create and frame:** record the Request and its expected impact during creation → human-confirmed
   problem and expected result → select its named PM, Designer and Developer. Preserve the original
   prediction. Expected impact creation, signed review and read-only saved detail are implemented locally;
   local checks passed. Naming participants and agreement remain target only. The removed vague
   research fields do not return. Saving a Request does not authorize execution under this target.
2. **Align:** agree on bounded discovery or delivery, including scope, timing, success, guardrails,
   complexity, dependencies, and unknowns. The other two participants explicitly align. A disagreement
   needs a short reason and blocks progress; no timeout or administrator override supplies agreement.
3. **Schedule and assign:** the trio agrees a start window; administrators can help resolve capacity
   conflicts. The creator/admin may assign the Designer, or a Designer may pick up unassigned work.
   Assignment is not agreement or permission to start; a replacement acknowledges the current agreement
   and cannot erase an unresolved concern.
4. **Explore as needed:** linked research, flows, designs, prototypes, or technical experiments support
   nonlinear work. Routine iterations stay in the Request. Material changes amend its agreement and
   require realignment; no mandatory diary or stage-by-stage completion.
5. **Ready to build → build:** confirm complete readiness for the agreed release. Use existing design and
   engineering evidence rather than retyping it in Lane; specialist implementation stays in its tools.
6. **Ready to release → release:** confirm relevant verification, measurement, audience, rollout/recovery,
   and ownership. Release is not inferred from a completed engineering task.
7. **Measure → close:** at the agreed post-launch window, the person who submitted the Request records
   actual results and evidence, compares them with the prediction and records the conclusion. Active work
   can be Done while the outcome is still Measuring. Closure requires actual results or a separately
   recorded exception with a reason; exceptions are excluded from measured-impact totals. The submitter
   owns closure even when someone else is the named PM; visible transfer remains recovery for lost access.
   A positive result is not required for closure.
8. **Further work → follow-up:** outcome-closed Requests do not reopen. New post-release work has a linked
   follow-up Request and fresh agreement/outcome. Closed-record factual corrections are append-only.
9. **Quarter/year review:** derive product-level results from the same Request records. Show actual versus
   predicted results, outstanding measurements and exceptions separately. Define the reporting period and
   combine only compatible, non-duplicated results; do not invent an overall impact score from unrelated
   metrics or use outcome reporting to rank individuals.

Across this chain, the product/journey record links the current experience, changes, decisions, design/dev
references and results. Its representation and Request-to-journey relationships remain design decisions;
the current flat Projects/list are not proof that this source-of-truth foundation exists.

**State-design checklist added by this clarification:** Expected impact missing/entered, unknown baseline,
both modes and review/detail continuity are implemented locally and under validation. Remaining target states:
discovery handling; participants missing, awaiting one/two/all agreements, recorded concern,
resolved concern and material change requiring renewed agreement; launch not yet happened/partial/complete;
measurement not due/due/overdue, measured above/met/below expectation, inconclusive/unavailable/never launched;
closure blocked/ready/closed, attributable ownership transfer and immutable corrections; quarter/year with
no launches, unmeasured work, mixed units, shared/overlapping results and exceptions. The remaining target
states are not approved enum names or a claim that they are already implemented.

**Target states to design when the increment is selected:** awaiting participants/alignment; a specific
concern and its resolution; material agreement revision; participant replacement; assigned-but-not-started;
readiness incomplete/complete; released-and-measuring; truthful exception closure; immutable closed history;
follow-up creation/linkage. These describe UX cases, not approved database enum names. No guest access or
functional-label permissions may be broadened implicitly while designing them.

---

## What this is NOT

- **Not visual design.** No colors, type, spacing, motion — those are your system, applied on top. This says
  _what's on each screen and what states exist_, not what it looks like.
- **Not the whole suite.** Ideas / Docs / Insights journeys are deliberately absent until those phases are
  selected by real usage. The approved pipeline above is not implemented by this document; outcome screens
  need a scoped increment and state review. Agentic design operations remain vision only.
- **Not a substitute for per-screen review.** Screen-level UX detail still gets nailed down in each gated
  build prompt and refined through your design eye — this is the shared skeleton, not the final pixels.
