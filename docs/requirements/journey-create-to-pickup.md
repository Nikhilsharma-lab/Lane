# Request journey: create to pickup (§4.1–4.4)

Part of `REQUIREMENTS.md`, which lists every part. Its scope rule applies here: only **Approved — current** is build authority.

## 4. End-to-end Request journey

### 4.1 Create the Request — Approved current

Anyone allowed by workspace access may submit a Request. The Request begins with the underlying problem, not
a prescribed interface or implementation.

Current Intake supports:

- A short title.
- A freeform description of the need or observed problem, including any useful context or feedback.
- The Goal as one of three choices, none preselected and never chosen by a label: Metric, Pass/fail check or No
  measurable impact (#491, #525). It is preserved through signed review and saved detail; locally implemented and
  locally verified. Current value may remain unknown; drafts may remain incomplete.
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
"Add a PRD or brief before pickup." (someone who can't add it reads "‹Requester› needs to add a PRD or brief before
pickup.", #591), after the Guest, goal and measurement-plan reasons; the server and the database both enforce it. The list shows "Needs a PRD or brief" on such Requests ("Waiting to be taken on" instead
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
- Unclear (refused, never saved; below)

For a solution or hybrid, Lane proposes a problem-framed version and explains why. The submitter may edit the
reframe and must confirm it before saving. The gate must preserve the submitter's meaning, expose uncertainty,
and fail recoverably. It must not fabricate user evidence.

**Start with the problem — 2026-12-12 (Nikhil):** for a solution or hybrid, the review tells the requester to start
with the problem, so the habit forms, in a notice under the "Review Request" heading that the heading's focus reads. A
solution gets a warning, "This is a solution, not a problem": "Describe the problem first: who is affected and what goes
wrong. Lane rewrote yours as a problem below. Check it, then create the Request." A hybrid gets an info notice, "Next
time, start with the problem": "Lane put the problem first and kept your suggested change. Check both, then create the
Request." A problem gets none. It replaces the line that said Lane's AI suggested the problem. Edit Request's
re-check shows the same notices, ending "then save your changes." instead, as an edit creates nothing. Copy only: no
migration, route or new AI call.

**Unclear — 2026-12-12 (Nikhil's approval):** the gate has a fourth answer, Unclear, for a title and description no
reasonable reader could understand: random characters, keyboard mashing, placeholder text ("test", "asdf") or words
with no product meaning. Short or vague Requests that still name something ("Checkout is confusing") are classified
as usual, and in doubt the gate does not choose Unclear. The gate refuses Unclear text: nothing is saved, no review is
signed, and the composer stays on the form with the text kept and focus on the Description. Its warning reads "Lane
couldn’t tell what this is about" and "Say who has the problem and what goes wrong for them. Then review again.
Your text is still here." (reworded in the plain-language pass, #592, 2026-12-12) The requester edits and reviews again. Edit Request's re-check refuses it the same
way and keeps the saved Request. Unclear is never a saved classification, and the gate still scores nothing.
Solution-shaped text is still reframed. No migration, route or new AI call.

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
