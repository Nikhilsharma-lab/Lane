# Authority notes

Part of `REQUIREMENTS.md`, which lists every part. Its scope rule applies here: only **Approved — current** is build authority.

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
