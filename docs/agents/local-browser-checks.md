# Signed-in browser checks on a local database

How to walk a change in the running app, signed in as any of Lane's three roles, without touching Lane Staging.
Use it for the browser half of "Verify production components in the running app".

Hard limits for every walk:

- The app talks to a **local** `lane_test_*` database. Hosted databases and their migrations are Nikhil's to run.
- The people, workspaces and invitations are local rows the e2e helpers make and delete. There is no cap and no
  outside identity service, and every role is real: never simulate one by editing code.
- Email goes only to Resend's test recipient (`delivered+<label>@resend.dev`, what `testEmail` and `createTestUser`
  use), and only where the walk needs a send. Resend Free allows 100 a day for everyone, so sign in by test cookie
  everywhere else.
- Never open, print, log or commit the main checkout's `.env.local` values. Never touch `.env.staging.local`.
- Screenshots, logs and notes live outside the repo, and not under `/tmp`, which macOS clears.

## 1. Local database with the full schema

The main Vitest configuration resets only the database assigned to the real Git checkout by
`src/test/test-database.ts`. It resolves the loopback `/lane_test` placeholder in `.env.test` to a
checkout-specific name. Never weaken that guard. Run the non-resetting safety suite first, then the one that
prepares the database:

```sh
pnpm exec vitest run --config vitest.architecture.config.ts
pnpm exec vitest run src/lib/env.test.ts
```

Use the exact name printed by `[test-setup]`. The reset applies migrations 0013 through the latest, with their
pre-migration fixtures. It is not a hosted restore. A reset deletes everything a walk made, and its sign-ins with
it. The run lease stops two resets, and the reset refuses a database that holds the demo workspace
(`pnpm seed:demo local`) until `LANE_TEST_RESET_DEMO=1` says the walk is over; `pnpm vitest run <file>` resets too.
A walk on rows of its own has no such guard, so finish it before running a test. The UI configuration has no
database setup.

## 2. Env

Write the git-ignored `.env.local` in the worktree. Made-up values are enough to sign in and walk every screen:

```sh
cat > .env.local <<'EOF'
BETTER_AUTH_SECRET=any-made-up-local-value-of-32-characters
NEXT_PUBLIC_APP_URL=http://localhost:3400
NEXT_PUBLIC_SUPABASE_URL=https://jznepeqghjixcrpuddym.supabase.co
SUPABASE_SECRET_KEY=made-up
ANTHROPIC_API_KEY=made-up
TRIAGE_TOKEN_SECRET=made-up
GOOGLE_CLIENT_ID=made-up
GOOGLE_CLIENT_SECRET=made-up
EOF
chmod 600 .env.local
```

`NEXT_PUBLIC_SUPABASE_URL` is Lane Staging's on purpose: the safety check in `e2e/helpers/safety.ts` pins it, and
nothing reads it until an attachment is used. Playwright gives the app `BETTER_AUTH_URL` and Cloudflare's published
always-pass Turnstile keys, so `.env.local` holds neither.

Some walks need real values. For those, copy the main checkout's file instead (read-only source), take Lane Staging's
database out of your copy, and set `BETTER_AUTH_SECRET` to a made-up value:

```sh
cp /Users/nikhilsharma/Documents/Work/Lane/.env.local . && chmod 600 .env.local
sed -i '' -E '/^(DATABASE_SSL_CA|BETTER_AUTH_SECRET)=/d; s#^DATABASE_URL=.*#DATABASE_URL=postgresql://nikhilsharma@localhost:5432/<name from §1>#' .env.local
printf '\nBETTER_AUTH_SECRET=any-made-up-local-value-of-32-characters\n' >> .env.local
```

Do the `sed` before you start anything: `next.config.ts` loads `.env.local` **over** the shell's variables, so a
`DATABASE_URL` in front of `pnpm dev` or `pnpm build` doesn't win. Playwright's server is safe either way (it sets
`LANE_ENV_FILE=/dev/null`).

| The walk needs                               | Names                                                       |
| -------------------------------------------- | ----------------------------------------------------------- |
| a code or invitation email that really sends | `RESEND_API_KEY`, `LANE_AUTH_EMAIL_FROM`                    |
| the real AI check when filing a Request (§7) | `ANTHROPIC_API_KEY`, `KV_REST_API_URL`, `KV_REST_API_TOKEN` |
| attachments (Lane Staging's private storage) | `SUPABASE_SECRET_KEY`                                       |
| a Google round trip (§5)                     | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`                  |

The `KV_REST_API_*` pair is Lane Staging's Upstash Redis or one of your own, never production's: a local app writes
its rate-limit counts there. Until 2026-12-10 the main checkout's `.env.local` held production's (#551).

Feature switches (`LANE_BILLING_ENFORCED`, … see `.env.example`) go in `.env.local` only for the walk.

## 3. Walk as each of the three roles

A walk is a throwaway Playwright spec that uses the e2e helpers, so the safety check, the fixtures, their clean-up
and the crash tripwire (`e2e/helpers/test.ts`, #552) are the suites' own. Put it at `e2e/walk-<ticket>.spec.ts` and delete it before you commit:

```ts
import { expect, test } from "./helpers/test";
import { createRoleWorkspace } from "./helpers/role-workspace";

test("walk", async ({ browser }) => {
  test.setTimeout(0);
  // One workspace; an Admin, a Member and a Viewer, each signed in in a browser of their own.
  const team = await createRoleWorkspace(browser, "Walk Harbour");
  try {
    for (const { page, name } of Object.values(team.people)) {
      await page.goto("/");
      // The frame names the workspace for every role.
      await expect(
        page.getByRole("complementary", { name: "Workspace sidebar" }).getByRole("heading", { name: "Walk Harbour" }),
      ).toBeVisible();
      await page.screenshot({ path: `<scratch folder>/${name}.png` });
    }
  } finally {
    await team.close(); // deletes everyone and everything in it
  }
});
```

Run it holding the shared browser lock (`~/Documents/Work/lane-build-notes/e2e-lock.md`):

```sh
LANE_E2E_ALLOW_REMOTE=1 LANE_E2E_LOCAL_DATABASE=1 \
DATABASE_URL=postgresql://nikhilsharma@localhost:5432/<name from §1> E2E_BASE_URL=http://localhost:3400 \
caffeinate -i pnpm exec playwright test e2e/walk-<ticket>.spec.ts --workers=1 --output=<scratch folder>/pw-out
```

Done when the spec passes and there is a signed-in screenshot for each role.

For the audit's grid (each role, light and dark, each width), `walkEach` in `e2e/helpers/walk.ts` runs one visit per
cell with the page already themed and sized, and names the screenshots:

```ts
await walkEach(team.people, "<scratch folder>", async ({ page, shot }) => {
  await page.goto(`/requests/${id}`);
  await expect(page.getByRole("main").getByRole("region", { name: "Recorded Request activity" })).toBeVisible();
  await shot("page"); // <scratch folder>/admin-light-1440-page.png
});
```

- **By hand**: add `--headed`, and `await team.people.admin.page.pause()` where you want to take over. The people
  exist until you press Resume. To sign in from another browser, print `email` and `password` and use the form (§4).
- **More fixtures**: `createTestUser`, `createTestWorkspace`, `addTestMember`, `setTestMemberRole`,
  `removeTestMember`, `createTestInvitation` (`e2e/helpers/{test-user,workspaces}.ts`), `seedRoleRequest`.
  `signInTestUser(page, user, orgId?)` sets the session cookie and loads no page, so `goto` next.
  `readTestSession(page)` says whose session the browser holds. To end a session as a revoke does, `endTestSessions(id)`.
- A page is only its HTML until React has it. Before a press, wait with `hydrated(control)` or `formReady(page)`.
- A run that is killed leaves its rows. They are local; the next §1 reset clears them.

## 4. Sign in through the real form

The fixture's `email` and `password` work on `/login`. Import `test` from `e2e/helpers/auth-forms.ts` instead of
Playwright's: Better Auth limits sign-in calls by address and local browsers share one, so it gives each test an
address of its own.

- **Turnstile** passes by itself with the test keys; wait for it with `passHumanCheck(page)`. Its frame says "For
  testing only". Every send spends the token.
- **An emailed code**: press send, wait for the code screen, then `replaceEmailCode(email, "sign-in" |
  "email-verification" | "forget-password")` puts a code you know in its place (246810). The send must succeed, so
  this needs the Resend names. Without them the screen says it couldn't send, which is how you walk that state.
- **A refused password** that is really in a breach list (`password123`) asks Have I Been Pwned over the network.

## 5. Google

The suites stop at Google's door. A real round trip needs a person at Google's screen:

1. The local Google client's values are in `.env.local` (§2). Its redirect addresses are `localhost:3000` and
   `localhost:3100` only, so the app must run on one of those ports.
2. Start the app on the local database (`LANE_ENV_FILE=/dev/null` is what makes this `DATABASE_URL` win):
   `LANE_ENV_FILE=/dev/null DATABASE_URL=postgresql://nikhilsharma@localhost:5432/<name from §1> BETTER_AUTH_URL=http://localhost:3000 TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA NEXT_PUBLIC_TURNSTILE_SITE_KEY=1x00000000000000000000AA pnpm dev`.
3. The person opens `http://localhost:3000/login`, presses Continue with Google and finishes there.
4. Delete their local rows with a §1 reset once the server is stopped.

## 6. What to cover, and what to record

- Light and dark; 390, 768, 1024 and 1440 with no sideways scroll; 200% zoom (a 720 px wide window).
- Keyboard only: focus order, focus return after dialogs and menus, Escape, focus on the first refused field.
- A touch phone (`isMobile`, `hasTouch`): a field's text is at least 16 px, or iOS zooms the page in on it.
- Reduced motion, accessible names and live announcements, and loading, empty, error (`context.setOffline(true)`)
  and long-content states. Long emails and workspace names are the ones that break a phone.

The hand-back lists what was walked and what was not (VoiceOver itself, a physical phone, hosted runs). Before it:
no walk spec, server or lock left behind, and `git status` shows only your intended changes.

## 7. Run e2e specs on the local database

`pnpm exec playwright test` normally targets Lane Staging. These switches run specs on your local database instead,
with the app on any local port (Playwright starts it; nothing may already be listening there):

```sh
LANE_E2E_ALLOW_REMOTE=1 LANE_E2E_LOCAL_DATABASE=1 \
DATABASE_URL=postgresql://nikhilsharma@localhost:5432/<name from §1> E2E_BASE_URL=http://localhost:<port> \
caffeinate -i pnpm exec playwright test e2e/<spec>.spec.ts --output=<scratch folder>/pw-out
```

- `LANE_E2E_LOCAL_DATABASE=1` accepts only a `lane_test_*` database on `localhost`/`127.0.0.1` and a local `http://`
  app. The run signs its test sessions with `.env.local`'s `BETTER_AUTH_SECRET`; the setup project proves the app
  accepts one before any suite runs. The main checkout's `.env.local` has none: there, put a made-up one in front
  of the command (`BETTER_AUTH_SECRET=any-made-up-local-value-of-32-characters …`) rather than editing that file.
- **The AI gate without real keys (#579).** On a local database with no KV (the made-up `.env.local`), Review
  Request runs the gate's own parsing and signing on local stand-ins: the AI check answers Problem, keeping the typed
  words (Unclear, which the gate refuses, for a title starting "asdf"; Solution, with a fixed problem, for one starting
  "Make the button"), and the limit is the same five reviews a minute, counted in the server's memory. No AI call is
  made. The app's log says so at startup. `src/lib/ai-review-stand-in.ts` turns them on only when the app has
  `LANE_E2E_LOCAL_DATABASE=1`, a local `lane_test_*` database, a local `http://` sign-in address, no KV and no
  Vercel names, so production and Lane Staging can't reach them (production also refuses to start without KV). With
  KV in `.env.local` (Lane Staging's or your own), the real check runs instead.
- **The CI set.** `scripts/e2e/ci-specs.sh` runs the specs CI runs (`.github/workflows/test.yml`, job `e2e`) the
  same way here: it resets this checkout's database, then runs them with made-up values only, whatever `.env.local`
  holds. Take the shared browser lock first. `LANE_E2E_START=1` builds and serves the production build, as CI does.
  The screenshot specs stay out of CI: their baselines are macOS-only (`-darwin`).
- `LANE_E2E_ALLOW_REMOTE=1` is still needed, on purpose: it is the consent for what stays remote. Specs with
  attachments write to Lane Staging's file storage, and the few with a real send use Resend.
- `LANE_E2E_START=1` serves the production build with `next start` instead of `next dev`, for a run against what
  ships and steadier timing. Build first, with the Turnstile test key in the bundle:
  `NEXT_PUBLIC_TURNSTILE_SITE_KEY=1x00000000000000000000AA pnpm build`.
- Under `next dev`, checks that only a production build can answer are skipped, with the reason in the report
  (#545, `e2e/helpers/production-build.ts`): `next dev` reads no page ahead, compiles each lazy part on its first
  request, names some lazy files differently in the server's page and the browser, and keeps only the sRGB fallback of
  wide-gamut colours. That covers loading ahead, load order, layout shift, painted colours and offline before lazy
  parts arrive. Run those specs with `LANE_E2E_START=1`, and re-record `e2e/theme-parity` only from a build.
- A check that words fit (a pill on a line, a name in a bar) depends on the font. CI's Linux draws Lane's text wider
  than a Mac, so a fit with a few pixels to spare here fails there (#708's first run). Leave room, and pass the CI
  set on CI before calling it done.
- Keep the Mac awake and its lid open: asleep, a run only fails its time limits. With the display off, headed
  (native) suites draw no frames.
- A staging run needs Lane Staging's own `BETTER_AUTH_SECRET` in `.env.staging.local`, which is checked by
  fingerprint (`e2e/helpers/staging-pin.ts`). That file is Nikhil's.
- The app Playwright starts reports nothing to Sentry, whatever `.env.local` says.
- Kept runs (logs, Playwright output, `error-context.md`) live in `~/Documents/Work/lane-build-notes/<build>/suites/`.
  An issue citing one gives its absolute path.

**Wait on what only the loaded state draws.** A placeholder can draw the same heading as the part it holds a place
for (`CODING_STANDARDS.md`, Browser specs). CI runs a spec its pull request adds or changes three more times
(`LANE_E2E_CHANGED_SINCE`), and before a spec joins the CI set, run it here with `--repeat-each=3` and
`LANE_E2E_START=1`.

**Scope locators to `getByRole("main")`.** While a page streams in, React keeps the finished page in a hidden
`div#S:<n>` for a moment before swapping it in, so a page-wide `#id` or text locator can match twice and fail strict
mode now and then (#624's `notification-settings.spec.ts`, 5 of 5 runs).

**A spec that fails only on Lane Staging:** suspect its **speed** before its data. Every spec makes fresh
workspaces, so staging's data rarely differs; its database is a cross-region round trip away, so its pages load
seconds later (#552).

- `LANE_E2E_DB_DELAY_MS=300` (local databases only) puts the app behind `scripts/e2e/slow-database.mjs`, which holds
  every database message 300 ms each way; fixtures still connect directly. `/intake` then loads in about 3.7 s.
- A race in the browser may still land only now and then. Once you know which code arrives late, pin it as
  `e2e/composer-opens-as-its-code-arrives.spec.ts` does: hold that chunk with `page.route`, slow the CPU
  (`Emulation.setCPUThrottlingRate`), and act as it lands. That spec went red every run, with no database delay.

**Comparing base and head** (a split or refactor that must keep the same pass/fail set):

- Run both sides with `--workers=1`. With 4–5 workers, timing-dependent tests fail on `main` too, and not the
  same ones from run to run ("the Requests list hands focus back to the row…" failed 8 of 8 in parallel, #499).
- Run `--project perf` only while the 1-minute load average (`uptime`) is under the core count
  (`sysctl -n hw.ncpu`). At load ~17, sidebar filters at 4x failed on both sides; at ~8 they passed on both.
- When only `e2e/` differs, one production build serves both sides: put base's specs beside head's as untracked
  files, or detach the worktree at base, and keep the same server and database.
- A test that flips between sides is run alternately on base and head, not in batches per side.

## 8. The metric popup on a real phone keyboard (#527)

Playwright's phone spec (`e2e/request-metric-popup-phone.spec.ts`) fakes the keyboard with a stand-in
`visualViewport`. Only a real phone shows what its keyboard does, so walk this by hand on an iPhone (Safari) and on
an Android phone (Chrome). A phone can't open the Mac's `localhost`, so walk it on Lane Staging once the release is
there.

Walk it twice on each phone, signed in as a Member and as an Admin. Viewers never reach a Goal form, because a
Viewer files and edits no Request, so they have nothing to walk here.

1. New Request, choose Metric, press its field. The popup opens as a second sheet over the form's, with the keyboard
   down, and shows 5 or 6 metrics.
2. Tap the search. The keyboard comes up, the popup's content ends at the top of the keyboard, and the description,
   the count line and the rows' second lines are hidden.
3. With the keyboard up, tap a row. The keyboard stays up until the pick, then the popup closes and the field names
   the metric.
4. As the Admin, search for a name the library doesn't have and choose "Add “…” to the Metrics library" (a Member isn't
   offered it: only Admins create their own metrics). Cancel and Add metric sit just above the keyboard, and the field
   you type in stays in sight as you move from field to field. As either, a Standard metric's questions (pick "Task
   completion rate") behave the same way.
5. With the popup open, go back (Android's Back, or the iOS swipe back). Only the popup closes; the Request form stays
   open with what you typed.

iOS Safari may pan the page when a field gets focus; the stand-in can't show that, so note it if it happens. Record
each phone's model, system and browser version, the role, and pass or fail per step, with screenshots outside the
repo.
