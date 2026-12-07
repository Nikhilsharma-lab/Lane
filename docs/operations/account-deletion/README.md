# Manual Account and Workspace Deletion Procedure

> **For agentic workers:** This is an operating procedure. It authorizes nothing by itself. Every production write below needs Nikhil's explicit go-ahead for that run, and the SQL is a template with placeholders, never a script to execute unattended. Nothing here happens automatically. `src/db/account-deletion-procedure-person.test.ts`, `src/db/account-deletion-procedure-replacements.test.ts` and `src/db/account-deletion-procedure-workspace.test.ts` run the blocks marked `-- step:` on a local test database; change a block and its test together.

**Goal:** When a person asks Lane to delete their account, or a workspace admin asks to delete a workspace, remove what Lane holds about them in a known order, within the window the Privacy page promises, without breaking the workspace they leave behind.

**Authority:** Plan §6.1 row G11 (a manual procedure), owner N+A, and #345 Q7: the procedure works entirely in Lane's database. Data shapes come from `src/db/migrations/` (Better Auth's tables are `0055`) and `src/db/schema/*.ts`. The rule that a Request outlives its creator comes from `REQUIREMENTS.md` "Closure ownership".

**Applies from the Better Auth cutover** (increment 6 of #349): staging from 2026-11-30, production from 2026-12-04. Before that production ran the earlier build, whose procedure is this file at commit `f2045e17`.

**Status:** Nikhil approved the privacy policy and deletion/retention rules on 2026-10-20. Operator: Nikhil Sharma, India. Privacy contact: uselaneapp@gmail.com. Acknowledge within 3 working days; aim to complete verified requests within 30 days, subject to applicable legal deadlines. Remove account identity and retain shared contributions under former-member attribution, separately reviewing personal information within content and removing it where required. Attribution changes alone do not anonymize content. No real-user deletion has been run against production.

**Approved backup rule:** Nikhil owns the manual retention process. Record each archive's creation date and location (including downloaded and off-machine copies), expire ordinary copies within 28 days, and on deletion record a deadline no later than 28 days after live deletion. Remove all relevant copies by that deadline and record completion. This applies to pre-migration copies containing personal data too. If restoring an older copy, reapply completed deletion requests before reopening access. Existing pre-cutover archives contain disposable test data. No automated expiry job is implied.

---

- [Where a person's data lives](where-data-lives.md) (§1–2)
- [Delete one person's account](delete-a-person.md) (§3)
- [Delete a whole workspace](delete-a-workspace.md) (§4)
- [Retention and privacy](retention-and-privacy.md) (§5–8)
