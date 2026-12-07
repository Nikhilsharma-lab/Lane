# Pre-GTM launch list

Part of `lane-roadmap.md` §3a, which sequences Lane's increments. Historical counts are not a current work estimate.

The implemented foundation is distinct from open cutover/release gates. Source: DEFERRED.md pre-launch gate,
AGENTS.md "FREE PILOT → FIRST PAYMENT", and the historical pre-GTM review. No payment is accepted until
every must-build is done and every inline deferred decision in §3a is explicit (built, deleted,
or trigger-gated). A 20–30-person free,
non-commercial pilot is explicitly approved on free tiers; it exists to validate Requests, not bypass the
paid-launch gate.

**Recorded launch checklist (historical counts are not a current work estimate):**

DEFERRED.md PRE-LAUNCH hard gate (8):

- [x] Rate limiter → Upstash (in-memory leaks, resets on deploy) → RESOLVED (sliding window 10/60s, fail-open; 3ad18fa, merged e368edc)
- [x] N+1 queries on detail page → single JOIN query → RESOLVED (aliased self-joins + 6 forge tests; merge 879b484)
- [ ] Board pagination → DEFERRED post-GTM 2026-07-12, exempt from the hard gate (main already has 200-cap + Done-25 with count affordance; cursor pagination is a scale problem invite-only launch won't hit; data-based trigger — ~120 active requests in any workspace — filed in DEFERRED.md)
- [x] Date hydration mismatch (server/client locale divergence) → RESOLVED (en-US pinned, relative-time.ts:11 + invite-row.tsx:74; 5f9dee1/6f49888 — checkbox caught up 2026-07-12)
- [x] HMAC signing → dedicated secret (not SUPABASE_SECRET_KEY) → RESOLVED in code (dedicated TRIAGE_TOKEN_SECRET, no fallback, loud throw; 5819295 — predated this list. Operational residues: secret value in .env.local + Vercel presence, filed in DEFERRED.md)
- [x] Duplicate client/server validation → shared zod schema → RESOLVED (shared request-schema.ts, both sides wired, + editedProblemText server-gap fix found in diagnosis; 4f52bae/25885dc/d6aba11)
- [x] Email confirmation → RESOLVED 2026-07-12: Resend SMTP + SPF/DKIM/DMARC configured; production URL
      is `https://app.uselane.app`; Confirm email enabled; live self-signup reached the persistent
      check-email screen, delivered and confirmed into onboarding; a server-verified invite bypassed confirmation,
      accepted successfully, and reached the correct shared board. Forge/unit and browser regression coverage pass.
- [x] RLS inert as defense — verify action guards sufficient → RESOLVED (guards verified airtight by sweep + 5 forged-orgId tests; RLS has no reachable surface post-Data-API-disable; live two-account check remains as the CLAUDE.md infra item below)

DEFERRED.md PRE-GTM must-build (1):

- [x] Disable PostgREST data API + delete 6 skipped RLS tests (precondition met, PR #27) → RESOLVED (dashboard-disabled + probe-verified 503 incl. secret-key root, 2026-07-12; 6 tests + hardcoded creds deleted on feat/close-postgrest-rls; suite 108/0)

Board polish — verdicts from build-or-delete review (2):

- [x] Status label/variant → shared util (small dedupe, prevents drift) → RESOLVED (request-status.ts, imported by board + detail; f7df09e — checkbox caught up 2026-07-12)
- [x] Card hierarchy → reframed problem leads, title secondary (on-thesis: the problem is the unit of work) → RESOLVED (page.tsx:140-149 reframed problem leads, title secondary; f7df09e — checkbox caught up 2026-07-12)

AGENTS.md infra (5):

- [x] Production cutover → RESOLVED 2026-12-04, on Better Auth rather than Clerk (ADR 0008). After verified
      exports, staging moved on 2026-11-30 (gate passed 2026-12-03) and production on 2026-12-04, accepted that
      day after the 8-step smoke test. Evidence: `docs/operations/better-auth-cutover.md` and its cutover log,
      #420. The 2026-09-24 Clerk staging run and the older Supabase Auth and Resend invite checks are historical.
- [x] Split prod / staging → RESOLVED 2026-07-13: the free `Lane Staging` Tokyo Supabase project was
      initialized from the canonical migration chain and paired with the separate `lane-staging` Vercel Hobby project
      at `https://lane-staging.vercel.app`. Live verification covered signup, Resend confirmation, onboarding, the
      persistent invite step, invite acceptance, membership creation, and the shared Requests board. Until managed
      backups exist: manual verified export before every migration; staging first, then production.
- [ ] Supabase Pro → deferred during the 20–30-person free pilot; required at the first payment/data-value trigger
      for managed daily backups. PITR is a separate paid add-on requiring an explicit cost decision.
- [ ] Vercel Pro → deferred during the free, non-commercial pilot; required before accepting the first payment.
- [x] Custom domain → RESOLVED 2026-07-12: `app.uselane.app` is production; `www.uselane.app` returns a
      path-preserving permanent 308 redirect; Vercel app URL and Supabase Site URL/callback allowlist use `app`.
- [x] Confirm workspace isolation with fresh second accounts → RESOLVED 2026-12-04: production's smoke test
      (runbook 6.2 step 4) found two fresh workspaces can't see each other's Requests, members or files. Staging's
      gate ran every increment 5 e2e suite first.

**Resolved (2026-06-26 / 2026-06-27):**

- Slug collision in workspace bootstrap → RESOLVED (bootstrap rework: name-derived slug, retry loop, unique constraint, forge test)
- Green badge on board → DELETED (violates the one-signal rule; the former evergreen signal was reserved for the gate at the time, and the current interaction signature is raspberry)
- Redundant per-card status badge → DELETED (section header already states status)
- Optimistic UI on lifecycle → DEFERRED post-GTM (trigger: after Tokyo co-location, if transitions still feel slow)
- `completeOnboarding` one-workspace invariant → RESOLVED (bootstrap IF FOUND early-return + profiles.id PK covers concurrent race; forge-tested)

**Conditional work:** `DEFERRED.md` retains scale/usage triggers and historical resolutions. Its older
auth, local-invitation, reassignment and peek claims must not override current source or Better Auth cutover
evidence. Do not interpret a historical item count as either open work or current launch clearance.
