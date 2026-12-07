# Request journey: success to close (§4.5–4.10)

Part of `REQUIREMENTS.md`, which lists every part. Its scope rule applies here: only **Approved — current** is build authority.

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
