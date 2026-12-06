# Lane

Lane is a problem-first product operating system for product teams. Its current product turns unclear or
solution-shaped Intake into an accepted Request, then carries that Request through a shared
Open → In Progress → Done workflow without surveillance or role-specific dashboards.

- Production: [app.uselane.app](https://app.uselane.app)
- Staging: [lane-staging.vercel.app](https://lane-staging.vercel.app)

## Start here

- `AGENTS.md` — repository rules and current build authority.
- `PRODUCT.md` — product thesis and permanent boundaries.
- `REQUIREMENTS.md` — behavioural requirements and decision status.
- `lane-roadmap.md` — validated sequence and phase gates.
- `DESIGN.md` — canonical product design authority: Arc UI only.
- `phase-0-ux-skeleton.md` — current journeys, screens, and states.
- `conventions-plan.md` — Lane information architecture and interaction conventions.
- `DEFERRED.md` — deliberate deferrals and their revisit triggers.

## Local development

Use Node.js 20 or newer and pnpm.

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

Sign-in is Better Auth, running inside Lane; `.env.example` explains every name. In `.env.local`, set
`BETTER_AUTH_SECRET` (generate one with `openssl rand -base64 32`) and `BETTER_AUTH_URL` (the app's own origin,
`http://localhost:3000`). Locally, Cloudflare's published Turnstile test keys are enough:
`NEXT_PUBLIC_TURNSTILE_SITE_KEY=1x00000000000000000000AA` and `TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA`.
Google sign-in also needs `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` from an OAuth client whose redirect URI is
`<BETTER_AUTH_URL>/api/auth/callback/google`; without them Lane doesn't offer it. Sign-in codes and invitations are
emailed only when `RESEND_API_KEY` and `LANE_AUTH_EMAIL_FROM` are both set. Keep the values only in the ignored
`.env.local`. Open [http://localhost:3000](http://localhost:3000), or run `pnpm dev -p 3100` when another project
holds port 3000 (and set `BETTER_AUTH_URL` to match). Never paste secrets into documentation, source control, or chat.

Better Auth owns identity and tenancy, with its tables in Lane's Postgres (ADR 0008). Supabase supplies Postgres and
private attachment storage only. Never add a parallel Lane membership or invitation model.

## Verification

```bash
pnpm lint
pnpm test
pnpm build
pnpm test:e2e
```

End-to-end tests use Lane Staging configuration. Database migrations are verified on staging before
production, with a verified manual export before every migration until managed backups are enabled.
