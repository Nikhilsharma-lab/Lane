# Quality, design system and delivery (§11–14)

Part of `REQUIREMENTS.md`, which lists every part. Its scope rule applies here: only **Approved — current** is build authority.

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
