# Account deletion: retention and privacy

## 5. Shared contributions retained, subject to personal-information review

- **Requests the person created** stay with the workspace, attributed to "Former member". `REQUIREMENTS.md` says closure ownership transfers to another active member when the creator leaves; it does not say the Request leaves with them.
- **Comments** they wrote stay, attributed to "Former member". Other people replied to them; removing them would hollow out the thread.
- **Attachments** they uploaded stay (3.5 is the exception).
- **Projects** they created stay; a Project belongs to the workspace.
- **Reviews** stay, with their name replaced: the answer, its reason and its history are the workspace's record.
- **Design review rounds** stay, with their name replaced. Responses keep `reviewerId` (an opaque id).
- **The `profiles` row** stays as a tombstone because the columns in 1.2 point at it with no `ON DELETE` rule.
- **Other people's data** that mentions the person in free text.
- **Workspace rows** when one member leaves.

**Bug reports are not kept** (#595 item 12, privacy policy effective 15 December 2026). A report is the person's message to Lane's operator, never workspace content: account deletion deletes every report filed with their email, open or closed, and its screenshots (3.6). Otherwise a report and its screenshots go after it closes, by the monthly run of `scripts/bug-reports/delete-reports.mts`, which also removes screenshot folders no report names (`docs/operations/bug-reports.md`, "Deleting reports"). Deleting a workspace leaves its people's reports to those two rules (section 4). A Lane issue written from a report never holds the reporter's name, email or workspace (`docs/agents/triage-labels.md`), so nothing in Lane's public repo needs deleting.

### 5.1 Not covered

Nikhil decided on 2026-11-24 that a Reviewer's name and a personal Free Requests address go too (3.3, statements 8 and 9), and on 2026-11-26 that the person's settings go (statement 5) and that a workspace they created whose Free Requests were never decided stops the deletion until they are (3.1). What the procedure still doesn't do:

- **A design review on a Closed Request.** Statement 7 of 3.3 stops with "Closed Request is immutable" if one names the person, and the whole transaction rolls back. The cutover starts from an empty database and nothing writes design reviews any more, so no such row is expected.
- **Payments.** Deleting a workspace doesn't cancel its Stripe subscription or delete its customer record (`workspace_billing`). Deferred until billing is switched on: `DEFERRED.md`, "BILLING SWITCHED ON".

---

## 6. Decision history — superseded by approval above

**Historical alternatives (not current policy).** The historical defaults below delete identity (account, name, email, notifications) and keep content (Requests, comments, attachments, Projects) anonymised. `REQUIREMENTS.md` and `PRODUCT.md` do not say whether a person may demand that their own content be erased from a workspace that still uses it. That is a legal and product call:

- Option A (default here): identity deleted, content anonymised and kept. Matches "Closed is permanent; corrections are append-only" and the closure-ownership transfer rule.
- Option B: identity deleted and the person's own Requests, comments and attachments deleted on request, with cascades removing other members' comments and attachments on those Requests. Simpler to promise, lossy for the workspace.
- Option C: A by default, B when the person insists and the workspace admin agrees in writing.

The 2026-10-20 approval adopts retention of shared contributions with separate review/removal of personal information as required. Never treat the workspace admin's preference as overriding an applicable deletion right. The options above are historical, not the current decision.

---

## 7. What the Privacy page should promise

Plain language, for the page the plan requires before any non-founder data (§6.1, P1–P5):

- "To delete your account, email uselaneapp@gmail.com from the address on the account. We confirm within 3 working days and complete the deletion within 30 days."
- "We delete your sign-in methods, sessions, workspace memberships and pending invitations, and remove your name and email from Lane's profile record. Requests, comments and files you added to a workspace stay with that workspace and are shown as from a former member." (Adjust if section 6 changes the default.)
- "Backup copies are kept for up to 28 days after deletion and then expire."
- "Workspace admins can ask us to delete a whole workspace, including all its Requests and files."
- List the processors: Supabase, Vercel, Resend, Cloudflare Turnstile, Google sign-in, Have I Been Pwned, Anthropic, Upstash, GitHub (Bug reports), and the monitoring provider chosen under decision 8.13.

The 3-working-day acknowledgement, 30-day target and 28-day maximum backup window were approved on 2026-10-20. The published privacy page is the current wording; these older examples are not stronger guarantees. Before executing a deletion, inventory every relevant local and off-machine copy and record its expiry deadline.

---

## 8. Record of deletions

Append one dated line per request: date received, type (person or workspace), the opaque id, date completed, which option from section 6 applied, and for a person how many Bug reports 3.6 deleted. No names, emails or report numbers here.

The first four are the production smoke test's cleanup (runbook `docs/operations/better-auth-cutover.md` 6.2).

- 2026-12-04 · workspace · `51gx2JshE9VEdZJZsUH7PViPa8mNpILL` · completed 2026-12-04 · no option (whole workspace, section 4); no contributions (smoke-test workspace B)
- 2026-12-04 · person · `du6KeliF5M33oB3Sv9ns5H8OOsv6ItK8` · completed 2026-12-04 · Option A; no contributions; Free Requests key kept (shared)
- 2026-12-04 · person · `zgtbNvId5735m9jNdEpXj37GKqGBpqkX` · completed 2026-12-04 · Option A; no contributions; Free Requests key kept (shared)
- 2026-12-04 · person · `MMZcWnaztuOpXcQGOGbg1B829vrBR400` · completed 2026-12-04 · Option A; no contributions; Free Requests key kept (shared)
