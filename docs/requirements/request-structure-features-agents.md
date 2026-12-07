# Request structure, large features and agents (§6–8)

Part of `REQUIREMENTS.md`, which lists every part. Its scope rule applies here: only **Approved — current** is build authority.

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
