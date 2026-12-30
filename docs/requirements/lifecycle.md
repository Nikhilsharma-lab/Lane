# Locked lifecycle contract (§5)

Part of `REQUIREMENTS.md`, which lists every part. Its scope rule applies here: only **Approved — current** is build authority.

## 5. Locked lifecycle contract

**2026-10-22 (#127):** a Request has one status line, the same in the list, board, peek and Request page:

`Open → In progress → Done → Measuring → Closed`

It is derived from the saved work status, the release and the closure; it is never stored. "Closed without a
result" is a form of Closed. Readiness checklists are guidance, not extra board columns, permission roles or
gates. The two lifecycles below are the saved facts the status line is read from.

### Work lifecycle

`Open → In progress → Done`

- **Open:** saved work not yet started; it may be awaiting reviews or capacity.
- **In progress:** active design, development, or delivery work.
- **Done:** active work has ended. Done does not mean the outcome has been measured or the Request has been
  fully closed.

Done may record a truthful completion reason:

- Released
- Cancelled
- Stopped
- Superseded
- Not launched

Admins and Members pick up work and mark Done; Viewers may not. Picking up assigns and starts work (§4.6); the
only pickup check is a complete measurement plan.

### Outcome lifecycle

The saved release and closure facts behind Done → Measuring → Closed.

- **Done (no release yet):** no outcome measurement is currently underway.
- **Measuring:** a release is recorded; the delivery has entered its agreed observation window.
- **Closed:** the Requester has recorded a measured result, or closed without a result.

A Request may close with:

- Measured result
- Inconclusive result
- Measurement unavailable
- Not launched or cancelled
- Rolled back
- Superseded by another Request

Every non-measured closure requires a reason in plain language. The interface must not visually shame or
deprioritize exception outcomes.
**Reconfirmed 2026-10-06:** these exception outcomes are separate from measured results and excluded from
measured-impact totals; display their counts and reasons separately so period reporting does not hide them.
Measured results may be positive, neutral or negative; Closed never means successful by default. An unlaunched
or cancelled Request may close directly from Not started with its reason, without a fabricated Measuring step.

### Who closes — the Requester

- The Requester closes the Request (measured, or without a result) and adds closure corrections. Nobody else
  does, admins included.
- Any active Admin or Member records, corrects or voids the release while the Request is Done or Measuring
  and not closed; Viewers never do, and nobody does after closure. Each change is attributed in history.
- Functional label does not grant closure permission.
- If the Requester leaves or loses access, a workspace Admin hands the Request to another active
  Admin or Member, with a reason, at any point after pickup (including after closure). Before any release,
  the handover starts the release record with no release in it.
- Handover must be visible and attributable; it may not happen silently. The former Requester loses close
  rights at once.

### Closed is permanent; corrections are append-only — Confirmed 2026-09-28

A Closed Request cannot reopen. Preserve its closure snapshot, commitment, outcome and evidence. Factual
errors may receive an attributable append-only correction displayed beside the original; never silently
overwrite history. A typo or mistaken evidence link is not new product work and must not inflate follow-up
counts. **Specified 2026-10-21 (#60):** only the Requester adds corrections, each naming
the corrected part (actual, guardrails, evidence, observation period or exception reason) with a reason; they
appear beside the unchanged closure record.

### Amendments and follow-up Requests — Confirmed 2026-09-28

| Situation                                    | Treatment                                                                                                                                        |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Routine exploration within planned scope     | Continue the same Request; no branch or change form.                                                                                             |
| Change before pickup                         | Edit the Request; editing resets every review.                                                                                                   |
| Material change after pickup, before release | Create a linked replacement Request with its own optional reviewers; creator explicitly confirms the original as permanent Superseded exception. |
| New work after release or closure            | Create a linked follow-up Request; the predecessor is not reopened.                                                                              |

The user-facing action is **Create follow-up Request**, not a Git-style branch/merge workflow. A follow-up
links back to the original Request and references useful problem context, artifacts and outcomes; it states
what changed and why, and has its own Requester (whoever created it), reviewers and success criterion;
carried-over reviewers start unanswered. Its Requester closes it. Context can carry forward; review answers and outcome completion cannot.

The original remains Closed if closed, or keeps its outstanding measurement obligation if still Measuring.
When subsequent work changes the measured experience, record the effect on the earlier measurement and its
limitations; never silently attribute the same result independently to both Requests. Use truthful exception
closure if the earlier result is no longer interpretable.

Reasons such as new requirement, new evidence, defect or changed dependency/constraint explain the relationship.
Track amendments and follow-ups at Request level, not as personal blame or quality scores. Necessary learning
and preventable rework are not equivalent. No automatic classification, rankings or analytics dashboard is
authorized by recording this history. Exact relationship storage and UI remain implementation-plan decisions.

**Same problem links (#195 item 7, #218, 2026-10-25, on the integration branch):** Admins and Members link two
Requests as Same problem, at any status including Closed; the link lives in its own table (migration 0051), so
neither Request's record changes. A Request is in one group at most: linking to any Request in a group joins the
whole group, and linking two grouped Requests combines the groups. Removing a link takes only that Request out; a
group left with one Request ends. Each Request's history records who linked it (and with which Request) or took it
out, and when. Deleting an Open Request removes its membership. The Request page shows "Iterations of this
problem" after the journey: the group oldest first by filing time, each with its status, goal and result
(or its reason when Closed without a result), the Request being read highlighted with its number ("3rd
iteration"). The number is worked out from creation order when read, never stored. Follow-ups keep their link and
their own list in the journey, can't be removed, and are not iterations unless also linked as Same problem. The
Outcome report shows each grouped Request's iteration note, linking to the group. Same problem links leave Request
list rows unchanged. Every role sees the links; Viewers change none.

**Follow-ups on the Requests list (#553, approved 2026-12-10; #562, on the integration branch):** "Create
follow-up Request" keeps its rule: active Admins and Members, once a Request is Measuring or Closed with a release.
It is now also in a Request row's right-click menu, and on Measuring it is a visible button instead of sitting under
"More". Created from the list, the person stays on the list. Created from the Request page, Lane opens the new
Request. On the Requests list and saved views, a Follow-up Request shows in its own group with a "Follow-up of LAN-n"
quiet text button (a pill until spec #715). It shows again, without it, nested under its Original Request, and each
level of a chain steps further in. A Request is never shown twice in one group. An Original Request's follow-ups start
shown and fold behind its "N follow-ups" text button. Filters apply to nested rows. A group counts its own Requests, a follow-up nested in its own group
included, and never a copy nested from another group; the 25 rows a group shows first are top-level rows, so
nested copies never use them up. When the Original Request is hidden from the reader (filters) or
isn't loaded yet, the follow-up shows flat with no Follow-up of button. Both copies are one Request for selection, bulk actions and
the preview. Search, the Inbox, My work and the Outcome report keep their shape. The list read gains only
`follow_up_of`. There is no new table, route or AI call.

Calls made in the build (2026-12-10): when filters hide a follow-up just created from the list, "Show it" widens only
the filters that hide it and focuses the copy nested under the original that was right-clicked; if the widened
filters still hide that original, it focuses the follow-up's own row instead (Nikhil kept this fallback on
2026-12-10, refining user story 12's "then focusing the nested copy"). A follow-up that shows the "Follow-up of
LAN-n" pill also has "Go to LAN-n" in its row menu, which does the pill's jump from the keyboard (Nikhil,
2026-12-10). The folded originals travel in the list address as one `folded-follow-ups` per original. A list without
grouping reads as a tree (a treegrid with levels) only while it shows nesting; otherwise it stays a grid.

---
