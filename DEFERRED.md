# DEFERRED.md — tracked deferrals from daily code reviews

Everything reviews flagged but we chose not to fix immediately. Organized by **trigger** — the moment each
item must be handled. Nothing here may quietly vanish: per CLAUDE.md's hard gate, every pre-launch item must
be **built or deleted** before the first paying customer.

Each item: what · why deferred · source review.

**Authority update — 2026-09-28:** the confirmed Request pipeline and alignment-first planning decision live
in `REQUIREMENTS.md` §§4–5/15 and `lane-roadmap.md` §3. This ledger preserves historical evidence and conditional
work; older local membership/Owner/Resend descriptions are superseded, by Clerk on 2026-09-24 and then by Better Auth (ADR
0008). No historical item reopens a
Closed outcome, or proves the current production cutover. Pipeline approval does
not authorize implementing these unrelated deferrals.

---

## Where each trigger lives

The entries live in `docs/deferred/`. Each open trigger is listed here by its heading, word for word.

| Trigger                                                                                                        | Part                                                               |
| -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| UN-DEFERRED 2026-10-10 — optimistic UI on lifecycle transitions                                                | [before-first-customer.md](docs/deferred/before-first-customer.md) |
| PRE-LAUNCH — hard gate (built or deleted before first paying customer)                                         | [before-first-customer.md](docs/deferred/before-first-customer.md) |
| BILLING SWITCHED ON — when LANE_BILLING_ENFORCED is turned on, or before the first payment                     | [before-first-customer.md](docs/deferred/before-first-customer.md) |
| NOTIFICATION AT-SCALE — Plane-sourced deferrals (notification recon, 2025-06-20)                               | [notifications.md](docs/deferred/notifications.md)                 |
| AFTER THE NOTIFICATION MODEL (#620) — when people ask for more than it built                                   | [notifications.md](docs/deferred/notifications.md)                 |
| AFTER REQUESTS VISUAL REVIEW — property and lifecycle decisions                                                | [product.md](docs/deferred/product.md)                             |
| GUEST ROLE-CHANGE — when assignment cleanup is needed                                                          | [product.md](docs/deferred/product.md)                             |
| GUEST INTAKE — invited shipped; public / anonymous deferred                                                    | [product.md](docs/deferred/product.md)                             |
| COMMENT PAGINATION / READ ACTION — when comments get a standalone fetch                                        | [product.md](docs/deferred/product.md)                             |
| GUEST / EXTERNAL INTAKE — when external requesters are added                                                   | [product.md](docs/deferred/product.md)                             |
| COMMAND PALETTE BUTTON — when phone users need the palette                                                     | [product.md](docs/deferred/product.md)                             |
| RELEASED OPERATIONAL WORK — when a team wants to report operational work as released                           | [product.md](docs/deferred/product.md)                             |
| SCORE UNIT — when a pilot team asks for NPS or SUS                                                             | [product.md](docs/deferred/product.md)                             |
| NEEDS A PRD VIEW — when people ask to find the Requests that need a PRD                                        | [product.md](docs/deferred/product.md)                             |
| SLUG ROUTING — when workspace slugs enter URLs                                                                 | [product.md](docs/deferred/product.md)                             |
| REPORTER FOLLOW-UP — when a reporter asks what happened to a Bug report, or reports pass about 20 a month      | [product.md](docs/deferred/product.md)                             |
| AUTH SURFACE TOUCH — next time auth routes are modified                                                        | [platform.md](docs/deferred/platform.md)                           |
| E2E BRING-UP — Playwright uses Lane Staging                                                                    | [platform.md](docs/deferred/platform.md)                           |
| CACHE COMPONENTS — when a later re-measure misses after the follow-up fixes, or Vercel Pro is bought           | [platform.md](docs/deferred/platform.md)                           |
| PHONE FIRST-LOAD SIZE — on Nikhil's go for a code diet                                                         | [platform.md](docs/deferred/platform.md)                           |
| AFTER THE BETTER AUTH CUTOVER — when auth email or account changes outgrow the first version                   | [platform.md](docs/deferred/platform.md)                           |
| RADIX LAYER UPGRADE — when @radix-ui/react-dismissable-layer moves past 1.1.19, or Radix fixes Escape upstream | [platform.md](docs/deferred/platform.md)                           |
| STANDARD METRIC SWITCHES TABLE — the next migration that touches the Metrics library, with Nikhil's approval   | [platform.md](docs/deferred/platform.md)                           |

Resolved entries are in [docs/deferred/resolved.md](docs/deferred/resolved.md), under their original trigger headings. So
are the triggers with nothing left open: PRE-GTM MUST-BUILD, RLS BACKSTOP (PATH 1), LOW PRIORITY / maybe never and
#523 DEPLOYED TO PRODUCTION.

## Editing the ledger

- **New deferral:** it goes in the part that holds its trigger. A new trigger gets a section in the part it fits and
  a row in the table above.
- **Resolved entry:** it moves to `resolved.md` under its trigger heading, struck through, with its RESOLVED note.
  Resolved entries don't stay in the live parts. When a trigger's last open entry resolves, its section and its row
  here go.
- **Full `resolved.md`:** when it would pass the token budget, rename it `resolved-through-YYYY-MM-DD.md` (a dated
  record, exempt from the budget) and start a fresh `resolved.md`.
- **Oversized part:** a part that grows past the token budget splits again, by trigger.
