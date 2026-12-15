# Lane Master Product Requirements

> **Status:** Product contract, created 2026-08-14; inception-to-closure contract confirmed 2026-09-28.
> **Purpose:** Define what Lane must do, what it must never do, what is already shipped, and which future
> requirements still need approval before implementation.
> **Scope rule:** A requirement marked **Approved — current** is build authority within the current roadmap
> gate. A requirement marked **Approved — target** or **future contract** is a locked rule but not permission to
> build it before the roadmap gate changes. **Proposed** and **Unresolved** items are never build authority.
> **Authority notes:** the dated notes (2026-09-28 to 2026-10-24) are in [docs/requirements/authority-notes.md](docs/requirements/authority-notes.md).

This is the product-behaviour master, not a monolithic implementation plan. `AGENTS.md` remains the primary
repository instruction file. `lane-roadmap.md` controls sequence, `DESIGN.md` controls the visual system,
`phase-0-ux-skeleton.md` and approved Paper artboards control journeys and states, and focused implementation
plans control code changes. If those documents disagree, work stops until the conflict is reconciled.

---

## Parts

| §            | What it holds                                                                                                                           | Part                                                                                           |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| —            | The dated authority notes, 2026-09-28 to 2026-10-24                                                                                     | [authority-notes.md](docs/requirements/authority-notes.md)                                     |
| §1–2         | Product thesis, permanent principles and refusals; users, labels, permission tiers                                                      | [thesis-and-access.md](docs/requirements/thesis-and-access.md)                                 |
| §3           | Product scope and authority: current scope, target contract, not authorized yet                                                         | [scope-and-authority.md](docs/requirements/scope-and-authority.md)                             |
| §4, 4.1–4.4  | Request journey: create, the AI gate, save and expose, optional reviewers                                                               | [journey-create-to-pickup.md](docs/requirements/journey-create-to-pickup.md)                   |
| §4.5–4.10    | Request journey: success, assign, explore, build readiness, release, measure and close                                                  | [journey-success-to-close.md](docs/requirements/journey-success-to-close.md)                   |
| §5           | Locked lifecycle contract: work and outcome lifecycles, who closes, corrections, follow-ups                                             | [lifecycle.md](docs/requirements/lifecycle.md)                                                 |
| §6–8         | Request information architecture, large features and customer journeys, agentic design operations                                       | [request-structure-features-agents.md](docs/requirements/request-structure-features-agents.md) |
| §9           | Learning from results                                                                                                                   | [learning-from-results.md](docs/requirements/learning-from-results.md)                         |
| §10 (part 1) | Current Requests scope: authentication and onboarding, Requests and Intake, membership and notifications, talking to Lane (Bug reports) | [current-scope.md](docs/requirements/current-scope.md)                                         |
| §10 (part 2) | Free Requests, paying for Lane, billing settings and lapsed plans, profile and theme                                                    | [billing-and-profile.md](docs/requirements/billing-and-profile.md)                             |
| §11–14       | Enterprise-grade quality, frontend and design system, delivery and validation, subsystem boundaries                                     | [quality-and-delivery.md](docs/requirements/quality-and-delivery.md)                           |
| §15          | Decision ledger                                                                                                                         | [decision-ledger.md](docs/requirements/decision-ledger.md)                                     |

### Editing the requirements

- New dated authority notes go in `authority-notes.md`, never in this index.
- A new requirement goes in the part that holds its section. A new § adds a row to this table.
- A part that grows past the token budget splits again on its own sub-sections.
