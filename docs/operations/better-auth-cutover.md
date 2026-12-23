# Better Auth cutover runbook

Takes Lane Staging, then production (`app.uselane.app`), from Clerk to Better Auth, so that nothing is done from
memory. Written for increment 6 of [#349](https://github.com/Nikhilsharma-lab/Lane/issues/349) from its runbook
outline and the spec, [#410](https://github.com/Nikhilsharma-lab/Lane/issues/410) (ticket
[#414](https://github.com/Nikhilsharma-lab/Lane/issues/414)). Binding decisions: #335 Q1, Q3, Q5, Q7–Q11, Q13, Q15,
Q16; #345 Q1–Q4; #333 Q9.

Every database and bucket step is a subcommand of the committed cutover kit, `scripts/cutover/kit.mts`. Every step
Nikhil runs is a wizard script outside the repository, in
`/Users/nikhilsharma/Documents/Work/lane-build-notes/inc6/wizards/` (section 9 lists them). A test
(`scripts/cutover/runbook.test.ts`) fails if this page names a kit subcommand, environment or option the kit doesn't
take, or quotes a pass, stop or failure line the kit doesn't print.

## 1. Dates and go-aheads

- **Production's cutover day: Friday 2026-12-04**, the day production goes live (Nikhil, 2026-12-03; planned for
  Thursday 2026-12-03 on 2026-11-27). Staging's run comes before it, and production's window opens only after
  staging's gate passes.
- **The cutover log** is [#420](https://github.com/Nikhilsharma-lab/Lane/issues/420), "Cutover log: Better Auth".
- **Production accepted: Friday 2026-12-04.** Production moved on its cutover day and passed the smoke test (6.2)
  the same day ([production's cutover log](https://github.com/Nikhilsharma-lab/Lane/issues/420#issuecomment-7433006381)).
  Increment 7 (retiring Clerk) has no waiting period (Nikhil, 2026-12-03, #349's "7. Retire Clerk", replacing #335
  Q4's 14 days): it starts once every increment 6 issue is closed and Nikhil gives his written go-ahead, and each
  external deletion follows production acceptance directly, with its own go-ahead. Each export is deleted no later
  than day 28, its delete-by date in the cutover log: staging's by 2026-12-28, production's by 2027-01-01.
- **Clerk retired: Wednesday 2026-12-09 (increment 7, section 11).** The Clerk rollback (section 7) ended with
  production's `0056` at 2026-12-09T04:42:15Z: the Clerk build can't run on production's schema, so only fixing
  forward applies. The last of the five deletions, the Clerk account, went at 06:31:02Z that day
  ([cutover log](https://github.com/Nikhilsharma-lab/Lane/issues/420#issuecomment-7542584147)). The freeze
  (section 9) ends when increment 7's closing docs PR, #548, merges.
- **Three go-aheads from Nikhil, each written on #349 or the cutover log (#420):** one for the staging run; one for
  production after the staging gate passes; one for deleting the Clerk-era dumps in `backups/` that are past 28
  days. Increment 6's approval covers code and docs only, not these.
- **The effective date.** Privacy and Terms show the production cutover day (4 December 2026) as their effective
  date, set in a commit made before the staging build, so the staging run tests the same commit production gets
  (#335 Q8). If the day moves, the new date is a new commit: rebuild staging from it and rerun the staging checks it
  affects (the deployed-build checks in 3.9 and Nikhil's look at `/privacy` and `/terms` in 6.1.5) before production.
- **The window keeps clear of 07:00 UTC** (12:30 IST), when `/api/inbox/daily` runs, so the daily job can't write
  between the export and the emptying. Start an environment's window no earlier than 07:15 UTC (12:45 IST), and only
  if it can finish, rollback budget included, before the next 07:00 UTC. The window wizard checks both: before it
  starts or resumes a step before the outage, that 2 hours fit before 07:00 UTC (75 minutes for the steps before the
  outage, 15 for the outage, 30 for a rollback), and again before the outage starts, that 45 minutes do. Starting
  between 12:45 IST and 18:00 IST leaves hours to spare.
- **Who.** **N** is Nikhil, **A** is an agent. Every step that takes a secret, reaches a hosted database or bucket,
  changes Vercel or uses an external console is Nikhil's, through a wizard. An agent prepares, reads results and
  writes the cutover log comment, and never sees a secret.

## 2. How the kit runs

- **From the main checkout**, `/Users/nikhilsharma/Documents/Work/Lane`, on the commit being cut over (the Better
  Auth build's commit). Node runs the kit directly; nothing to install beyond `pnpm install`.
- **Shape:** `node scripts/cutover/kit.mts <subcommand> <staging|production|rehearsal> [--dir D] [--folder F]`.
  The working folder (`--dir`) defaults to the git-ignored `backups/better-auth-cutover/`. The runbook always uses
  the default.
- **Secrets.** The kit asks for each secret on the terminal: "Copy … to the clipboard, then press Enter. Copy it
  now; copying a command from Claude replaces it." It reads the clipboard and clears it at once. When it refuses
  what it read, it says what the clipboard starts with: the scheme, or the text before the first `:` or space (at
  most 40 characters), never anything after `://` or of a password or key; for example "It starts with
  "postgres.<ref>:": add postgresql:// in front" or "It's empty: copy it after this prompt appears". Copy each from
  the place the prompt names:
  - the database: Supabase → the project → Connect → **Session pooler** (port 5432), with the password filled in.
    The kit refuses the transaction pooler (port 6543), the other environment's project, a placeholder such as
    `[YOUR-PASSWORD]` and any options after `?`. A refusal prints, for example,
    "That is Supabase's transaction pooler (port 6543). The kit needs the session pooler (port 5432) or the direct
    connection. Nothing was done." and exits 2;
  - the bucket: Supabase → the project → Project Settings → API Keys → the **secret key** (`sb_secret_…`);
  - `rehearse` only: your local Postgres server, `postgresql://<you>@127.0.0.1:5432/postgres`;
  - the export's passphrase is never on the clipboard: `gpg` asks for it itself. `export` asks three times (twice to
    encrypt, once to check), `rehearse` and `restore` once each. Use a new passphrase per export, kept only in your
    password manager.
- **Exit codes:** 0 ok; 1 stop (the runbook doesn't go on) or failed; 2 refused or misused, with nothing touched and
  nothing logged.
- **The step log.** Each run appends one JSON line to `backups/better-auth-cutover/<env>/steps.log` (UTC time,
  step, result, counts, SHA256s; never a secret) and starts by printing `Last logged step: …`. A session that broke
  resumes from that line: every subcommand is safe to rerun. The cutover log comment is written from this file.
- **Exports** sit in `backups/better-auth-cutover/<env>/lane-<env>-<time>/`: the encrypted archive
  (`….tar.gpg`) and `manifest.json` beside it (counts, newest timestamps, object paths and checksums, no row data).
  They hold password hashes and sessions from the cutover on (#333 Q9): never commit, copy or share them, and delete
  each by the date `export` prints.

## 3. Before each window

Do these for staging first, then, after staging's gate and Nikhil's production go-ahead, for production. Nothing in
this section changes what anyone sees: the Clerk build keeps serving.

| #    | Who | Step                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | It should show                                                                                                                                                                                           | If it doesn't                                                                                                                                                                                                                                                                                                                                 |
| ---- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 3.1  | A   | **The effective-date commit** (section 1), merged to `main` before the staging build.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `/privacy` and `/terms` say "Effective 4 December 2026"; the legal pages' tests pass.                                                                                                                    | No staging build until it is in.                                                                                                                                                                                                                                                                                                              |
| 3.2  | N   | **Staging's schema level with production's at 0054**, before staging's export: wizard `0-staging-schema-diff.sh`, which runs `node scripts/cutover/kit.mts schema-diff staging production` (read-only; asks for both databases).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `Schema diff: ok. Nothing was changed.`                                                                                                                                                                  | `Schema diff: stop. <n> difference(s). Bring staging level with production by a migration, export first. Nothing was changed.` Bringing staging level is ordinary migration work: an export first (this kit's `export staging` counts), staging only, with its own go-ahead. Then run it again. Production is never changed to match staging. |
| 3.3  | N   | **Production's Google sign-in client** (production only): wizard `1-google-production-client.sh`. A Web client in a new Google Cloud project, `lane-production-auth`, so the live Clerk sign-in's project (`uselane-production`) and its consent screen aren't edited while Clerk is live. Origin `https://app.uselane.app`, the one redirect `https://app.uselane.app/api/auth/callback/google`; the consent screen asks only for openid, email and profile, has `uselane.app` as its authorized domain, and is published (In production), not limited to test users. No logo, which would start Google's brand verification.                                                                                                                                                                                                                 | The client ID and secret are in Nikhil's password manager only.                                                                                                                                          | Google shows the full secret once: add a new secret on the client's page and use that.                                                                                                                                                                                                                                                        |
| 3.4  | N   | **Turnstile widgets:** wizard `2-turnstile-widgets.sh`. Production: a new widget for `app.uselane.app` only. Staging: the widget from increment 3 for `lane-staging.vercel.app`, or a new one if there isn't one with real keys (increment 5's walk used Cloudflare's test keys).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Site key and secret key in Nikhil's password manager.                                                                                                                                                    | Rotate the secret in the widget's settings and use the new one.                                                                                                                                                                                                                                                                               |
| 3.5  | N   | **Vercel env names, recorded, then the eight names set** on the project's **Production** environment: wizard `3-vercel-env.sh <env>`. It first records the names (never values) already there to `lane-build-notes/inc6/<env>-vercel-env-names-<date>.txt`, on its first run only (a rerun keeps that file: it is what the rollback's fallback reads), and says whether Inbox email's names (`LANE_EMAIL_DELIVERY`, `LANE_EMAIL_FROM`, `CRON_SECRET`) are present. Then it sets `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` (`https://lane-staging.vercel.app` or `https://app.uselane.app`), `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `TURNSTILE_SECRET_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `RESEND_API_KEY` (a key from the Resend account that verified `mail.uselane.app`) and `LANE_AUTH_EMAIL_FROM` = `Lane <auth@mail.uselane.app>`. | The names file, and `env list` showing all eight on Production.                                                                                                                                          | A production server doesn't boot without the first six (#398). If `LANE_EMAIL_DELIVERY` and `LANE_EMAIL_FROM` are already set and `RESEND_API_KEY` isn't, the wizard stops: adding the key would switch Inbox email on, and this increment neither switches it on nor off. Nikhil decides first, then reruns it.                              |
| 3.6  | N   | **`BETTER_AUTH_SECRET`**: staging's is the one in the git-ignored `.env.staging.local`, whose SHA256 is the e2e pin (`e2e/helpers/staging-pin.ts`); the wizard checks the fingerprint before it sends it. Production's is new: the wizard generates it with `openssl rand -base64 32` and pipes it straight into Vercel. It is kept nowhere else, not even the password manager.                                                                                                                                                                                                                                                                                                                                                                                                                                                               | The wizard says the fingerprint matched (staging) or that a new secret went to Vercel (production).                                                                                                      | Staging: a mismatch means the file isn't staging's; the e2e run would refuse to start. Fix the file, never the pin.                                                                                                                                                                                                                           |
| 3.7  | N   | **The rollback target, recorded and tagged:** wizard `4-deploy-better-auth-build.sh <env>`, first stage. The deployment serving the environment now (`vercel inspect` of its domain), its ID into `lane-build-notes/inc6/cutover-record.env`, and an annotated tag `better-auth-rollback-<env>` on its commit, pushed. (On 2026-11-21 both served `24e077e0`.)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | The deployment ID (`dpl_…`) and the tag.                                                                                                                                                                 | If the serving commit isn't the one you expect, stop and find out why before going on.                                                                                                                                                                                                                                                        |
| 3.8  | N   | **The Better Auth build, deployed without the domain:** same wizard. A clean `git archive` of the build commit, linked to the project, then `vercel deploy --prod --skip-domain`. Production gets exactly the commit that passed staging.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | A Ready production deployment that serves no domain, its URL and ID recorded.                                                                                                                            | A failed build changes nothing; fix and deploy again.                                                                                                                                                                                                                                                                                         |
| 3.9  | N   | **The build checked** (same wizard): it boots and `/login` renders Lane's form (title "Sign in · Lane", no Clerk script). That is all that can be checked before the window. `/api/auth` can't be: every `/api/auth` route answers 500 until 0055 exists, because Better Auth keeps its rate limit in the database's `rate_limit` table (`src/lib/auth-server.ts`), and `/api/auth/ok` is one of the routes in `disabledPaths`, so it always answers 404. 4.10 checks `/api/auth` after the promote.                                                                                                                                                                                                                                                                                                                                           | `/login`'s title is "Sign in · Lane" and it has no Clerk script.                                                                                                                                         | A protected deployment answers `curl` with 302 (to Vercel's login) or 401: the wizard then reads `/login` with `vercel curl /login --deployment <url>` from the linked folder, as the logged-in account. If that fails too, open the deployment's `/login` in a browser signed in to Vercel. A build that fails this is never promoted.       |
| 3.10 | N   | **The restore's database role owns `public`** (once per project): wizard `4b-replication-role-check.sh <env>`. It opens the project's SQL Editor and puts the read-only query below on the clipboard to paste and run. It changes nothing. On a pass the wizard records the check's time in `lane-build-notes/inc6/cutover-record.env`; the window wizard warns if it isn't there.                                                                                                                                                                                                                                                                                                                                                                                                                                                             | One row: `tables <n>, not owned by you 0, functions you can't run 0` (`<n>` is how many tables `public` has: 24 at 0054, 30 once 0055 is applied, one more on production for its legacy waitlist table). | Any other count means `restore` would fail on this project: some table in `public` belongs to another role, or a function a table's check calls isn't `postgres`'s to run. Stop: no window opens until the rollback can run.                                                                                                                  |
| 3.11 | A   | **Local tools** on Nikhil's Mac: `pg_dump`, `pg_restore` and `psql` at version 17 (Homebrew), `gpg`, and local Postgres on `127.0.0.1:5432`, signed in as a superuser (Homebrew's default user is one: `rehearse` makes and drops a throwaway role for its drill). The main checkout on the build commit with `pnpm install` done.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `pg_dump --version` says 17.                                                                                                                                                                             | Install or fix them before the window.                                                                                                                                                                                                                                                                                                        |

3.10's query (the kit's `OWNER_CHECK`, `scripts/cutover/rollback.mts`; `runbook.test.ts` holds this copy to it):

```sql
select format('tables %s, not owned by you %s, functions you can''t run %s',
  count(*),
  count(*) filter (where pg_get_userbyid(c.relowner) <> current_user),
  (select count(distinct d.refobjid) from pg_depend d
    left join pg_constraint k on d.classid = 'pg_constraint'::regclass and k.oid = d.objid
    left join pg_attrdef a on d.classid = 'pg_attrdef'::regclass and a.oid = d.objid
    join pg_class t on t.oid = coalesce(k.conrelid, a.adrelid)
    where d.refclassid = 'pg_proc'::regclass and t.relnamespace = 'public'::regnamespace and t.relkind in ('r', 'p')
      and not has_function_privilege(d.refobjid, 'execute'))) as result
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p');
```

**Why 3.10 is there.** `restore` loads the export's rows with `pg_restore --data-only` into a plain SQL file, then
runs it with `psql --single-transaction`. In that one transaction it first reads every foreign key of `public`'s
tables (each definition as `pg_get_constraintdef` gives it) and every user trigger's state, drops those keys and
disables those triggers (`ALTER TABLE … DISABLE TRIGGER USER`), so the tables load in any order and no trigger
rewrites a timestamp. After the rows it puts each trigger back in its state and adds each key back as it was, which
checks every row. Any error rolls all of it back. Postgres lets a table's owner do each of these; nothing needs a
superuser, and Supabase's `postgres` role isn't one. So the restore needs `postgres` to own every table in `public`,
and to be allowed to run the functions the tables' checks and defaults call (Lane revokes EXECUTE on some of them
from PUBLIC). The query counts exactly those. The SQL Editor runs as `postgres`, so `current_user` is the role
`restore` connects as. Lane's migrations ran as `postgres`, which is why it should own them all.
An earlier kit loaded the rows with `SET LOCAL session_replication_role = replica` instead. On 2026-11-29 Lane
Staging's SQL Editor, as `postgres`, refused it: `ERROR: 42501: permission denied to set parameter
"session_replication_role"`, so that restore would have failed on Supabase (it passed locally only because the local
server runs as a superuser). The rehearsal's rollback drill now runs as a local role that owns the copy's tables and
isn't a superuser, and runs this query as it first, so the rehearsal proves the hosted path; 3.10 checks the one
thing it can't, who owns the hosted project's tables. Sources are in section 10.

**Timing `restore` against the 30-minute rollback budget.** A rollback is the deploy half (one `vercel rollback`,
seconds) and `restore`. `restore`'s time grows with the bucket: it removes every file (100 per call), uploads every
file, then downloads each again to check its SHA256, while the rows are small (a few minutes at most). `export`
downloads every file once, so: **restore ≈ 3 × export's time + 5 minutes.** The window wizard records each step's
time and prints this estimate after every export, from that export's own time. In production's window it also
prints one before the export: right after `state production`, it scales staging's export time by production's file
count from that run (staging's seconds × production's files ÷ staging's files; if staging had no files, it says the
estimate waits for production's export). If an estimate is over 20 minutes, the wizard stops before the outage for
Nikhil's call.

## 4. The window

One environment at a time, staging first. Nikhil runs wizard `5-cutover-window.sh <env>`, which runs every kit step
below in order from the main checkout, records each step's start, end and exit code (no output, no secret) to
`lane-build-notes/inc6/<env>-timings.log`, and stops at the first step that doesn't pass. Rerunning the wizard after a
break offers to start from the step after the last one it timed with exit 0 (that step again if it didn't pass; the
wake check after a finished window or a rollback). Enter takes the offer. A resume inside the outage goes on whatever
the time.

| #    | Who | Step                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | It should show                                                                                                                                                                                                                                                                                                                                                 | If it doesn't                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ---- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 4.1  | N   | **Wake check** (staging only): open the Lane Staging project in Supabase. If it says it is paused, Resume project and wait until it is healthy. Then load `https://lane-staging.vercel.app/login`.                                                                                                                                                                                                                                                                                                                                                                                                                                                 | The project is active and `/login` loads.                                                                                                                                                                                                                                                                                                                      | Free projects pause after a week of low activity. Don't start any timed step on a project that is still resuming.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 4.2  | N   | **The rollback target is still serving:** the wizard compares the deployment serving the domain with the one recorded in 3.7.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | The same `dpl_…`.                                                                                                                                                                                                                                                                                                                                              | Someone deployed since 3.7: record and tag again (3.7) before going on.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 4.3  | N   | `node scripts/cutover/kit.mts state <env>`: read-only. Migrations present, rows per `public` table, files in `request-attachments`, case-only duplicate emails, Stripe or Slack IDs.                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `State: ok. Nothing was changed.`                                                                                                                                                                                                                                                                                                                              | `State: stop. Fix what's listed before the export. Nothing was changed.` with `STOP: profiles has <n> email(s) that differ only in case, so 0055's unique index would fail or split a person:`, `STOP: workspace_billing holds a Stripe ID for workspace(s) <ids>; emptying would strand it in Stripe.` or `STOP: slack_connections holds a Slack ID for workspace(s) <ids>; emptying would strand it in Slack.` Settle each with Nikhil (no hand edits in production under time pressure), then start again. Clerk stays live.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 4.4  | N   | `node scripts/cutover/kit.mts export <env>`: the dump of `public`, every file in `request-attachments`, the manifest, encrypted with gpg (asks for the passphrase three times).                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | `Export: ok. The plain copies are removed. Next: rehearse <env>.` and, before it, the archive's SHA256 and "Delete by: <date> (28 days after it was taken). Record that date in the cutover log."                                                                                                                                                              | `FAILED: The dump has no data for <tables>. The export was not kept.` or `FAILED: The archive doesn't decrypt to what was encrypted. The export was not kept.`: nothing is kept; run it again.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 4.5  | N   | `node scripts/cutover/kit.mts rehearse <env>`: asks for the local server only. Restores the latest export into a throwaway local database and folder, checks every count and checksum, drills the rollback on the copy as the export was taken, as a local role that owns the copy's tables and isn't a superuser, as Supabase's `postgres` (3.10's query first, then empty the copy, restore it, check again), then applies every migration the copy lacks (0055, since increment 7 0056, section 11, since #544 0057–0060, since #544 part 4 0061, since #630 0062–0064, since #661 0065, and since #668 0066), and drops the copy and the role. | `Rehearse: ok. Every count and checksum matched <name>, the rollback drill emptied the copy and restored it to match again, and the copy reached <migration>. The copy and its folder are dropped.` (the last migration the kit knows: 0056 for increment 7's kit, 0060 since #544, 0061 since #544 part 4, 0064 since #630, 0065 since #661, 0066 since #668) | `Rehearse: stop. Nothing outside the throwaway copy was touched. Don't apply any of 0055–0066 until a rehearsal passes.` A `STOP:` line above it names the problem: a changed file or count means export again.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 4.6  | N   | `node scripts/cutover/kit.mts apply <env>`: only after a passing rehearsal of the latest export; the duplicate-email check, then 0055 with `psql -v ON_ERROR_STOP=1` in one transaction with a lock timeout. The Clerk build ignores 0055.                                                                                                                                                                                                                                                                                                                                                                                                         | `Apply: ok. <env> is at 0055. Next: check-writes <env>.` The kit applies one migration per run; since increment 7 a run at 0055 goes on to 0056 (section 11), so increment 6's window never reruns it.                                                                                                                                                         | `Apply: stop. 0055 didn't run. Nothing was changed.` after `STOP: The latest export of <env> (<name>) hasn't passed a rehearsal with this 0055. Run rehearse <env> first.` or `STOP: <env> isn't at 0054 (latest: <migration>). 0055 comes after 0054 only.` A psql failure rolls the whole file back. 0055 may stay if a later step stops (#410 story 40).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 4.7  | N   | `node scripts/cutover/kit.mts check-writes <env>`: read-only, just before the outage. Rows and newest `created_at`/`updated_at` per table and the bucket's files, against the export.                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `Check writes: ok. Nothing was written since <name>.`                                                                                                                                                                                                                                                                                                          | `Check writes: stop. Something was written after the export. Export <env> again and rehearse it before going on. Nothing was changed.` Go back to 4.4, then 4.5 and 4.7 (skip 4.6: the database is already at 0055). `Check writes: stop. Nothing was changed.` after `STOP: There is no export of <env> to check against. Run export <env> first.`: start at 4.4.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
|      |     | **The outage starts.** The wizard notes the time. Budget: 15 minutes to 4.11.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |                                                                                                                                                                                                                                                                                                                                                                |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 4.8  | N   | `node scripts/cutover/kit.mts empty <env>`: only inside the window (a rehearsed export and a passed `check-writes` for it, or a passed `empty` for it on a rerun until `check-zero` passes; never after a `restore`). Every table in `public`, read from the catalog now, truncated in one statement in one transaction, sequences restarted. No other schema is touched.                                                                                                                                                                                                                                                                          | `Empty: ok. Every table in public is at 0 rows. No other schema was touched. Next: empty-bucket <env>.`                                                                                                                                                                                                                                                        | `Empty: stop. Nothing was emptied.` after `STOP: There is no export of <env>. The runbook empties only after export, rehearse, apply and check-writes <env> pass.`, `STOP: The latest export of <env> (<name>) hasn't passed a rehearsal. Run rehearse <env>, apply <env> and check-writes <env> first.` or `STOP: The last check-writes <env> didn't pass against the latest export (<name>). Run check-writes <env>; if it stops, export and rehearse again.`: nothing was touched, the outage hasn't really begun; go back. `STOP: check-zero <env> passed after the emptying: the outage is over. Emptying again needs a new export: export, rehearse, apply and check-writes <env> first.` or `STOP: restore <env> ran after <name> was taken. After a rollback, export, rehearse, apply and check-writes <env> again before emptying.`: a repeat cutover starts again from 4.3. `FAILED: Emptying failed and was rolled back, so nothing was emptied. <postgres error>`: rerun once; a second failure inside the budget is a rollback (section 7). |
| 4.9  | N   | `node scripts/cutover/kit.mts empty-bucket <env>`: every object, any depth, 100 at a time; never the bucket or its settings. Rerun until 0.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | `Empty bucket: ok. request-attachments holds 0 files; the bucket and its settings are as they were. Next: promote the Better Auth build, then check-zero <env>.`                                                                                                                                                                                               | `Empty bucket: stop. <n> files are left. Run empty-bucket <env> again until it reports 0.` (with `STOP: A batch of <k> files wasn't all removed: <error>` for each failed batch): the wizard offers to rerun. `Empty bucket: stop. Nothing was removed.` means it was outside the window, as 4.8.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 4.10 | N   | **Promote the Better Auth build** recorded in 3.8: `vercel promote <staged deployment ID>` (the wizard runs it with the project's scope). No rebuild: it is the build checked in 3.9. Then the wizard checks Better Auth itself, which answers now that 0055 is applied: `https://<host>/api/auth/get-session`, with no session cookie.                                                                                                                                                                                                                                                                                                            | The domain serves the Better Auth build: `/login` is Lane's form, and `https://<host>/api/auth/get-session` answers 200 with `null`.                                                                                                                                                                                                                           | A refused or failed promote that isn't fixed inside the budget is a rollback (#335 Q16). A deployment that was promoted before can't be promoted again (a repeat cutover needs a fresh 3.8). A 500 from `get-session` means the build can't reach its tables or its secret; not fixed inside the budget, that is a rollback too.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 4.11 | N   | `node scripts/cutover/kit.mts check-zero <env>`: read-only. Every table in `public` and the bucket at 0, before anyone signs up. Better Auth's request counter, `rate_limit`, is left out and its rows are reported: every `/api/auth` call writes it, 4.10's `get-session` check included, and it isn't anyone's data.                                                                                                                                                                                                                                                                                                                            | `Check zero: ok. Every table in public is at 0 rows, Better Auth's request counter aside, and request-attachments holds 0 files. Nothing was changed.`                                                                                                                                                                                                         | `Check zero: stop. Something is in <env> after the emptying. Roll back with restore <env>, then repeat the cutover. Never delete rows or files by hand.` with `STOP: <table> holds <n> row(s).` or `STOP: request-attachments holds <n> file(s).` Rows after the emptying mean a rollback and a repeat, never a hand deletion (#335 Q10.6).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
|      |     | **The outage ends.** The wizard notes the time and the outage's length.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |                                                                                                                                                                                                                                                                                                                                                                |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

During the outage, don't run `check-writes`: after `empty` it stops (harmlessly; the window stays open for that
export). A mid-outage rerun of `empty` or `empty-bucket` is fine until `check-zero` passes. Once it passes, or once
`restore` has run, the window is closed for that export: emptying again takes a new export, rehearsal and writes check.
`restore` itself is never held back.

## 5. After the window

Nikhil runs wizard `6-after-window.sh <env>`.

| #   | Who | Step                                                                                                                                                                                   | It should show                                                                                   | If it doesn't                                                                                                                                                                                                                                                    |
| --- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 5.1 | N   | **Nikhil signs up first** on the environment's `/signup` (production: with Google, #335 Q7 step 1), creates the workspace in Onboarding and becomes its Admin. No seed script, no SQL. | The new workspace's Requests with its Free Requests and first-run guide, as any new workspace.   | Sign-up or workspace creation failing for everyone is the "nobody can sign in" trigger (section 7).                                                                                                                                                              |
| 5.2 | N+A | **Acceptance:** the staging gate (section 6) on staging; the smoke test (section 6.2) on production.                                                                                   | Every check recorded in the cutover log.                                                         | Section 7's triggers decide between a fix and a rollback.                                                                                                                                                                                                        |
| 5.3 | N   | `node scripts/cutover/kit.mts check-blanks <env>`: read-only, after real sign-ups including Google.                                                                                    | `Check blanks: ok. No profile image, workspace logo or workspace metadata. Nothing was changed.` | `Check blanks: stop. Nothing was changed.` with `STOP: <table>.<column> holds a value in <n> row(s). Lane keeps it empty.` The hook that blanks Google's picture or the workspace fields isn't working: fix forward (not a rollback trigger), then run it again. |
| 5.4 | A   | **The cutover log comment** (section 8), from the step log, the timings log and the acceptance results.                                                                                | One comment per environment on #420, "Cutover log: Better Auth".                                 | Nothing secret, no token, no exported data in it.                                                                                                                                                                                                                |

## 6. Acceptance

### 6.1 The staging gate (#335 Q13; #410 stories 47–55)

All on `lane-staging.vercel.app`, after the wake check (4.1).

1. **Schema parity** (3.2) before staging's export.
2. **The whole runbook, timed** on staging's own database and bucket: sections 3–5, with the timings log. Staging's
   outage length is the estimate for production's.
3. **Every increment 5 e2e suite** against staging (A, after Nikhil's staging go-ahead), from the main checkout:
   `LANE_E2E_ALLOW_REMOTE=1 E2E_BASE_URL=https://lane-staging.vercel.app pnpm test:e2e`. The target check
   (`assertE2ETarget`, staging mode) refuses unless the database, storage and `BETTER_AUTH_SECRET` fingerprint are
   staging's. Its accounts are made by the test-only setup in `e2e/helpers/`, on staging only, never in production.
   All four roles, every sign-in method, the invitation states, a reset signing out other devices, removal and the
   last-Admin rule. A failure is fixed in the product or the test as its own commit, which reruns the checks it
   affects (#335 Q8). The suites have only run against a local database with Cloudflare's test key: if a suite stops
   at the real Turnstile widget's challenge, record which, and Nikhil checks that flow by hand in 6.1.5.
4. **The hosted re-checks** (#344):
   - Supavisor's transaction mode with `prepare: false`: Vercel's `DATABASE_URL` is the transaction pooler; the e2e
     run and Nikhil's walk passing on it is the check. Any `prepared statement` error in the Vercel logs is a stop.
   - A real Turnstile key on sign-up, code sends and reset, and none on password or Google sign-in (Nikhil, by
     hand: the widget appears on those three screens only).
   - **Speed**, from `hnd1` to `ap-northeast-1` (Nikhil, after his walk has made a few Requests and read an Inbox
     item): `/Users/nikhilsharma/Documents/Work/lane-build-notes/b9/scripts/staging.sh` (it opens a browser; sign in
     yourself), then `perf-staging.sh` in the same folder (it opens one too). Each keeps the signed-in session only
     in an owner-only temporary folder that it deletes when it ends, however it ends, and compares what staging
     serves with the build commit 3.8 recorded. Results go to `lane-build-notes/inc6/staging-speed/` and
     `staging-perf/`. Compare `report.md` with the Clerk baseline,
     [#291's results](https://github.com/Nikhilsharma-lab/Lane/issues/291#issuecomment-7061494472) (for example,
     sign in signed out: 0.93 s returning on desktop, 5.81 s on the phone). Form ready is the sign-in and sign-up
     pages' "usable" time. Sign-in itself (submit to the Requests list) isn't timed by the read-only script: Nikhil
     times three password sign-ins on desktop and records the median. The Server-Timing steps are now `session`,
     `workspace`, `shell`, `data` and `render` (increment 5 removed `clerk`). Staging's workspace is new and small, so
     compare per-page times, not data volume.
   - The hook blanking `logo` and `metadata`, and `image` staying empty: 5.3.
5. **Nikhil walks the journey** himself: sign up, sign in by password, email code and Google (the staging Google
   client's redirect for `lane-staging.vercel.app` works), invite, accept, file a Request, an attachment, Settings
   → Profile and Members, sign out; and `/privacy` and `/terms` show "Effective 4 December 2026".

The gate passes when all five do. Any code change after that reruns the checks it affects, and production gets that
exact commit, with no soak (#335 Q8).

### 6.2 The production smoke test (#335 Q7)

Nikhil, on `app.uselane.app`, with Google and three plus-addresses (`+member`, `+guest`, `+b`), as done on
2026-12-04:

1. Sign up with Google; create workspace A; you're its Admin.
2. Invite `+member` as Member: `+member` signs up from the invite with a password and verifies the code.
3. Invite `+guest` as Guest: `+guest` signs up from the invite with a password and verifies the code, signs out,
   then signs in with "Email me a sign-in code instead". An email code never creates an account (`emailOTP`'s
   `disableSignUp: true` in `src/lib/auth-server.ts`), so the code sign-in comes after the sign-up.
4. `+b` signs up and creates workspace B. A person is in one workspace at a time (Onboarding opens only for someone
   with no workspace, `src/app/(auth)/onboarding/page.tsx`), and `+guest` stays in A for step 8. A and B can't see
   each other's Requests, members or files: each workspace's Members list shows only its own people, and `+b`
   opening the address of one of A's Requests gets nothing of it.
5. Reset `+member`'s password: the other devices are signed out.
6. Upload an attachment and open it: the signed link downloads the file (a 60-second download link,
   `createSignedUrl` in `src/lib/attachment-storage.ts`). Copy the link from the browser's downloads list, sign
   out, wait a minute and open it: it fails.
7. Draft recovery survives a reload.
8. Remove `+guest`: their next click loses access.

Afterwards, delete the `+member`, `+guest` and `+b` accounts (section 3 of `docs/operations/account-deletion/delete-a-person.md`) and
workspace B (section 4, `delete-a-workspace.md`), which also tests that procedure. Record each in section 8
(`retention-and-privacy.md`). Viewer and the
Member/Guest edge cases are covered on staging only. Better Auth counts `get-session` per address (100): a burst of
429s from one address during the smoke test points to that, not the cutover.

## 7. Stops, budgets and rollback

- **Budgets (#335 Q16).** Steps 4.1–4.7 that fail stop with no harm: Clerk is live, nothing visible changed, 0055
  may stay; retry another day. Inside the outage (4.8–4.11), anything not fixed within 15 minutes is a rollback. A
  rollback has 30 minutes.
- **Rollback triggers (#335 Q5).** Roll back first and diagnose after, when any of these can't be fixed the same
  day: workspace isolation is broken; a role can do more than it should; nobody can sign in by any method; the
  session or role check can be skipped from the client. Everything else is fixed forward. **Nikhil makes the call.**
- **Procedure:** wizard `rollback.sh <env>`, timed against the 30 minutes.
  1. **The deploy half:** `vercel rollback <recorded deployment ID>` puts the Clerk deployment recorded in 3.7 back
     on the domain. It reuses that build and the env it was built with, so it doesn't pick up the Better Auth names;
     it is never a rebuild. (Vercel calls this an Instant Rollback; `vercel promote` refuses a deployment that was
     promoted before.) On Hobby it reaches only the immediately previous production deployment, so it works if
     nothing was promoted after the Better Auth build.
  2. **The fallback,** when Vercel refuses (for example "To rollback further than the previous production
     deployment, upgrade to pro."): remove from the project's Production environment the Better Auth names that
     increment 6 added, first. The wizard reads them from the names file 3.5 recorded and leaves any name that was
     there before (a `RESEND_API_KEY` Inbox email already had, say), so Inbox email is as it was. Then deploy the commit tagged `better-auth-rollback-<env>` with `vercel deploy --prod --skip-domain`
     from a clean `git archive`, check that `/login` is Clerk's, and `vercel promote` it.
  3. **The data half:** `node scripts/cutover/kit.mts restore <env>`. It asks for the database, then the storage
     secret key, then gpg asks for the export's passphrase once. It opens the latest export and checks it before
     touching anything, then empties every `public` table (Better Auth's included, so no password hash or session
     survives) and the bucket, restores the export's rows into the schema as it stands (0055 stays, #335 Q2),
     uploads every file under its path and content type, and checks rows, newest timestamps, and each file's SHA256
     and type against the manifest. The rows load in one transaction that only the tables' owner needs: it drops
     `public`'s foreign keys and disables its tables' user triggers, loads the rows, puts each trigger back as it was
     and adds each foreign key back as it was, which checks every row (section 3, "Why 3.10").
     - Pass: `Restore: ok. <env> holds exactly what <name> holds: every table's rows and newest timestamps, and every file's SHA256 and content type, matched the manifest. Tables the export doesn't have are empty.`
     - `Restore: stop. Nothing was emptied or restored.`: the export didn't open (its `STOP:` line says why). Nothing
       changed.
     - `Restore: stop. <env> doesn't match <name> yet. Run restore <env> again.`: rerun; each run starts by emptying.
     - `FAILED: The export's rows didn't restore and were rolled back: every table in public is empty, and every foreign key and trigger is as it was. Run restore again once what psql said is fixed. <psql error>`
       psql's error is terse: it names the table and the constraint, never the row.
  4. Check `/login` is Clerk's and Nikhil can sign in to his Clerk-era workspace. Record the rollback in the cutover
     log with its timings.
- **After a rollback** Vercel turns off auto-assignment of production domains; that's fine, since Lane deploys with
  `--skip-domain` anyway. A repeat cutover starts again at section 3.7 (a fresh Better Auth deployment, since a
  promoted one can't be promoted again) and section 4 from the export.
- **The Clerk rollback ended with production's `0056`, at 2026-12-09T04:42:15Z** (increment 7, section 11). The
  Clerk build can't run on a schema without `profiles.avatar_url`, so `restore` refuses (`STOP: <env> is at 0056, and the Clerk rollback ended with 0056: the Clerk build can't run on this schema. Fix forward.`),
  the triggers above no longer lead to a rollback and only fixing forward applies. Clerk itself was retired the same
  day, so this section is a record of increment 6. The rollback was rehearsed locally only (the rehearsal's drill),
  never timed on staging (Nikhil, 2026-11-27), and never used.

## 8. The cutover log comment

One comment per environment on the "Cutover log: Better Auth" issue,
[#420](https://github.com/Nikhilsharma-lab/Lane/issues/420) (#335 Q9), written by an agent from
`backups/better-auth-cutover/<env>/steps.log` and `lane-build-notes/inc6/<env>-timings.log` (the after-window
wizard drafts it to `lane-build-notes/inc6/<env>-cutover-log.md`):

- the checklist of sections 3–6, ticked;
- the commit, the Better Auth deployment ID and the rollback target's deployment ID and tag;
- timings: each step's length, the outage's length, form ready, sign-in and queries per page (6.1.4);
- the export's name, archive SHA256 and row counts per table, and its file count;
- the export's deletion date (`deleteBy` in the step log's export line);
- Nikhil's go-ahead for this environment, quoted with its link.

No secret, token, connection string, passphrase or exported data, and no email address beyond Nikhil's own.

## 9. After production

- **The freeze (#335 Q11).** From production's cutover on 2026-12-04 until Clerk was retired, production got only
  fixes to the cutover and, in increment 7, its build (section 11). Feature work kept merging to `main`, which
  deploys nothing. The Clerk rollback ended with production's `0056` on 2026-12-09, and Clerk was retired that day
  after the fifth deletion (11.4). **The freeze ends when increment 7's closing docs PR, #548, merges;** from then on
  production takes feature work again, under `AGENTS.md`'s rules (a verified export before every migration, staging
  first). `main` after `49ceb6c9` needs #523's migrations 0057–0060, so nothing past that commit deploys until #544 has
  applied them.
- **The Clerk-era dumps** in `backups/` past 28 days are deleted on production's cutover day, behind Nikhil's third
  go-ahead (#345 Q3): wizard `delete-old-dumps.sh` lists only the files that hold Clerk-era rows: database dumps
  (`*.dump`, `*.dump.gpg`, `*.dump.gz`), the 2026-10-20 production export (`*.tar.gpg`), and the release kits' row
  snapshots (`*-before.json`, `*-after.json`; Nikhil, 2026-11-29), at any depth, the release kits' folders included,
  last changed more than 28 days ago. It lists them by name and date only (never opening one), and never a manifest,
  verification record, script, note or folder. It deletes each one Nikhil says yes to, and leaves
  `backups/better-auth-cutover/` alone. Record the deletion in the cutover log by file count and date, never by
  names or contents.
- **The docs PR** after production acceptance (A): records the acceptance date;
  changes the phrases in `AGENTS.md` and the other canonical docs that say production moves at increment 6; the FREE
  BETA checklist's production lines; and a handoff entry in `docs/SESSION-STATE.md`. Done for 2026-12-04's
  acceptance (#417).

### The wizards

In `/Users/nikhilsharma/Documents/Work/lane-build-notes/inc6/wizards/`; run each with `bash <file> [env]`. None
prints, logs or stores a secret: each secret goes from the clipboard, a git-ignored env file or `openssl` straight
into the command that needs it, and the clipboard is cleared after.

| Wizard                                                                 | Step                                                               |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `0-staging-schema-diff.sh`                                             | 3.2                                                                |
| `1-google-production-client.sh`                                        | 3.3 (production)                                                   |
| `2-turnstile-widgets.sh`                                               | 3.4                                                                |
| `3-vercel-env.sh <env>`                                                | 3.5, 3.6                                                           |
| `4-deploy-better-auth-build.sh <env>`                                  | 3.7–3.9                                                            |
| `4b-replication-role-check.sh <env>` (named for the check it replaced) | 3.10                                                               |
| `5-cutover-window.sh <env>`                                            | 4.1–4.11, and the restore estimate (section 3, "Timing `restore`") |
| `6-after-window.sh <env>`                                              | 5.1–5.4, 6.1 and 6.2 checklists                                    |
| `rollback.sh <env>`                                                    | 7                                                                  |
| `delete-old-dumps.sh`                                                  | 9                                                                  |

## 10. Facts this runbook relies on

Fetched 2026-11-27.

- Vercel CLI: [`vercel env`](https://vercel.com/docs/cli/env) (`env list`/`add`/`remove` with `--environment`,
  values from stdin, Production variables are Secret by default, `--force` overwrites);
  [`vercel deploy`](https://vercel.com/docs/cli/deploy) (`--prod --skip-domain` doesn't assign the domains; stdout is
  the deployment URL; `--build-env` gives the build step a variable: since 2026-12-23 each release passes
  `--build-env LANE_BUILD_COMMIT=<commit>`, which next.config writes into the build for a Bug report's "Lane build"
  line, since a CLI deploy of a `git archive` has no `VERCEL_GIT_COMMIT_SHA`); [`vercel promote`](https://vercel.com/docs/cli/promote);
  [promoting deployments](https://vercel.com/docs/deployments/promoting-a-deployment) (a staged production build
  promotes without a rebuild; a deployment promoted before can't be promoted again: roll back to it);
  [`vercel rollback`](https://vercel.com/docs/cli/rollback) and
  [Instant Rollback](https://vercel.com/docs/instant-rollback) (no rebuild, env unchanged; Hobby reaches only the
  previous production deployment; auto-assignment is turned off afterwards); [`vercel inspect`](https://vercel.com/docs/cli/inspect);
  [`vercel link`](https://vercel.com/docs/cli/link).
- Supabase: [connecting to Postgres](https://supabase.com/docs/guides/database/connecting-to-postgres) (session
  pooler on 5432, transaction pooler on 6543 without prepared statements, direct connection for `pg_dump` and
  restores); [security notice 9314](https://supabase.com/changelog/9314-security-patch-notice) ("The SQL Editor will
  also default to using `postgres` role", fetched again 2026-11-29);
  [roles and superuser access](https://supabase.com/docs/guides/database/postgres/roles-superuser) (`postgres` isn't a
  superuser). Seen, not read: on 2026-11-29, in Lane Staging's SQL Editor as `postgres`,
  `select set_config('session_replication_role', 'replica', true)` failed with `ERROR: 42501: permission denied to
  set parameter "session_replication_role"`, whatever Supabase's backup and restore guide and that notice suggest, so
  `restore` doesn't set it; [API keys](https://supabase.com/docs/guides/api/api-keys) (the secret key, under API Keys);
  [project pausing](https://supabase.com/docs/guides/platform/free-project-pausing) (Free projects pause after 7 days
  of low activity; Resume project).
- PostgreSQL 17: [ALTER TABLE](https://www.postgresql.org/docs/17/sql-altertable.html) (a table's owner may drop and
  add its constraints and disable and enable its user triggers; only internally generated constraint triggers need a
  superuser, and `DISABLE TRIGGER USER` leaves those alone; adding a foreign key checks every existing row unless
  `NOT VALID`); [`session_replication_role`](https://www.postgresql.org/docs/17/runtime-config-client.html) (only a
  superuser or a role granted SET on it may change it). The kit's tests run `restore`, and the rehearsal runs its
  drill, as a local role that owns the tables and isn't a superuser.
- Google: [OAuth clients](https://support.google.com/cloud/answer/15549257) (Web application, redirect URIs, the
  secret shown once, Add Secret); [audience](https://support.google.com/cloud/answer/15549945) (Testing vs In
  production; name, email and profile need no test-user list).
- Cloudflare Turnstile: [widget management](https://developers.cloudflare.com/turnstile/get-started/widget-management/dashboard/)
  and [hostnames](https://developers.cloudflare.com/turnstile/additional-configuration/hostname-management/) (a
  hostname covers its subdomains; no scheme or path).
- Resend: [API keys](https://resend.com/docs/dashboard/api-keys/introduction) (a key's value can't be viewed after
  it's created; sending access, optionally restricted to a domain).

## 11. Increment 7: retiring Clerk

Spec [#514](https://github.com/Nikhilsharma-lab/Lane/issues/514), ticket
[#516](https://github.com/Nikhilsharma-lab/Lane/issues/516). Binding decisions: #335 Q2, Q4 as changed on 2026-12-03
(no waiting period), Q5, Q11 and Q14.7; #345 Q6 (the switch-off order; nobody is notified); #333 Q9. The increment 7
PR removed Clerk's packages and env names, added `0056` (it drops `profiles.avatar_url`), stopped the users schema
naming that column and taught the kit 0056 (11.5). Merging it deployed nothing. What follows runs after it merges.
Every step Nikhil runs is a wizard in `/Users/nikhilsharma/Documents/Work/lane-build-notes/inc7/wizards/` (11.6).

**Done, 2026-12-09.** The increment 7 build is `c6cac29c` (#521). Staging applied 0056 on 2026-12-06 and passed on
2026-12-08. Production served the build from 2026-12-08T10:21:52Z and applied 0056 at 2026-12-09T04:42:15Z, which
ended the Clerk rollback. The five deletions followed that morning, and Clerk was retired on 2026-12-09. Every step
is on the cutover log, #420.

### 11.1 Order, go-aheads and rollback

- **Go-aheads, each written on #349 or the cutover log (#420):** one for staging; one for production, after
  staging passes; one for each of the five deletions, in 11.4's order; one for deleting each export at its delete-by
  date. Nothing in this section starts on its own, and Nikhil can stop between any two steps.
- **Expand, then contract.** On each environment the increment 7 build serves first and is checked; only then does
  `0056` run there. The build no longer names `avatar_url`, so it works before and after 0056. The build before it
  (`41e2b23b`, production's Better Auth deployment since 2026-12-04) still names the column: once 0056 has run, it
  fails on every query of `profiles`.
- **Rollback until an environment's 0056:** a problem with the increment 7 build goes back to the deployment
  recorded in 11.2 or 11.3 step 1, with `vercel rollback <recorded deployment ID>` (Hobby reaches the immediately
  previous production deployment, which it is, since nothing is promoted in between). It reuses that build and env:
  no rebuild.
- **That deployment rollback stops working once 0056 runs on the environment.** The recorded build still names
  `avatar_url`, which 0056 drops, so rolling back to it after 0056 puts a broken build on the domain. After 0056,
  fix forward.
- **#335 Q5's triggers apply until production's 0056.** Until then, a trigger caused by Better Auth itself still has
  section 7's Clerk rollback. **Production's 0056 ends the Clerk rollback:** the Clerk build can't run on that
  schema, `restore` refuses a database at 0056 (11.5), and from then on only fixing forward applies. It ended at
  2026-12-09T04:42:15Z.
- **The freeze ends when the closing docs PR, #548, merges,** after the fifth deletion (11.4). Until then production
  gets only the increment 7 build and fixes to it; from then on it takes feature work again (section 9).
- **Exports.** Each export taken here is new, with its own delete-by date (day 28) in the cutover log: staging's
  increment 7 export by 2027-01-03, production's by 2027-01-06. Staging's increment 6 export is still deleted by
  2026-12-28 and production's by 2027-01-01. Each deletion needs its own go-ahead.

### 11.2 Staging, behind the staging go-ahead

| #      | Who | Step                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | It should show                                                                                                                                                                                                                                                                                                                                                                         | If it doesn't                                                                                                                                                                                                |
| ------ | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 11.2.1 | N   | **The rollback target, recorded and tagged:** wizard `1-deploy-build.sh staging`. The deployment serving `lane-staging.vercel.app` now, its ID into `lane-build-notes/inc7/retirement-record.env`, and an annotated tag `inc7-rollback-staging` on its commit, pushed.                                                                                                                                                                                                                                                                                                                                                                                                                    | The deployment ID (`dpl_…`) and the tag.                                                                                                                                                                                                                                                                                                                                               | If the serving commit isn't the one you expect, stop and find out why.                                                                                                                                       |
| 11.2.2 | N   | **The increment 7 build, deployed without the domain:** same wizard. A clean `git archive` of the merged commit on `main`, then `vercel deploy --prod --skip-domain`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | A Ready production deployment that serves no domain, its URL and ID recorded.                                                                                                                                                                                                                                                                                                          | A failed build changes nothing; fix and deploy again.                                                                                                                                                        |
| 11.2.3 | N   | **The build checked** (same wizard): `/login` and `/api/auth/get-session` on the staged deployment (through `vercel curl` when it's protected).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `/login`'s title is "Sign in · Lane" with no Clerk script; `get-session` answers 200 with `null`.                                                                                                                                                                                                                                                                                      | Never promote a build that fails this.                                                                                                                                                                       |
| 11.2.4 | N   | **Promote** (same wizard): `vercel promote <staged deployment ID>`, then the same two checks on `https://lane-staging.vercel.app`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | The domain serves the increment 7 build.                                                                                                                                                                                                                                                                                                                                               | `vercel rollback <11.2.1's deployment ID>` (11.1), then diagnose.                                                                                                                                            |
| 11.2.5 | N   | **Export, rehearse and apply:** wizard `2-export-rehearse-apply.sh staging`. It first checks that the domain serves 11.2.2's deployment, then runs `node scripts/cutover/kit.mts state staging` and goes on only at 0055, then `node scripts/cutover/kit.mts export staging`, `node scripts/cutover/kit.mts rehearse staging` and `node scripts/cutover/kit.mts apply staging`, stopping at the first that doesn't pass.                                                                                                                                                                                                                                                                  | `Latest migration: 0055` from `state`, whatever its verdict (11.5); `Export: ok. The plain copies are removed. Next: rehearse <env>.`; `Rehearse: ok. Every count and checksum matched <name>, the rollback drill emptied the copy and restored it to match again, and the copy reached 0056. The copy and its folder are dropped.`; `Apply: ok. <env> is at 0056. Next: state <env>.` | Any other domain: the wizard stops before the kit, because 0056 must never run under a build that names `avatar_url`. Each kit stop is in 11.5. A stop before `apply` changed nothing; rerun from that step. |
| 11.2.6 | N   | **After 0056** (same wizard): `node scripts/cutover/kit.mts state staging` and `node scripts/cutover/kit.mts check-blanks staging`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `Latest migration: 0056`, `Missing: none`, whatever state's verdict; `Check blanks: ok. No profile image, workspace logo or workspace metadata. Nothing was changed.`                                                                                                                                                                                                                  | Fix forward. Rolling back to 11.2.1's deployment no longer works (11.1).                                                                                                                                     |
| 11.2.7 | N   | **The suites:** wizard `3-staging-suites.sh`, from a checkout of the build commit. The full unit suite, `pnpm test`; then every e2e suite against staging's database, `LANE_E2E_ALLOW_REMOTE=1 pnpm test:e2e` with no `E2E_BASE_URL`: Playwright starts the build's own app on `localhost:3100` against Lane Staging's database, with Cloudflare's test Turnstile key (the target check refuses any other database, 6.1.3); then the failures again with `--last-failed --workers=1`. Never `E2E_BASE_URL=https://lane-staging.vercel.app`: specs that need the app their checkout started, and every sign-in spec at the real Turnstile widget, fail there by design (31 on 2026-12-07). | Every suite passes on staging without Clerk (#349). A spec that also fails on the commit before the build, compared base and head on local databases (`docs/agents/local-browser-checks.md` §7), isn't the build's: Nikhil decides whether it waits.                                                                                                                                   | A failure is fixed in the product or the test as its own commit, which reruns the checks it affects. If the fix changes the build, production gets the new commit only after staging reruns from 11.2.1.     |
| 11.2.8 | N   | **Nikhil's look:** sign in by password, email code and Google; open Requests and a Request; Settings → Profile and Members, everyone shown as initials; sign out.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Everything as on `41e2b23b`.                                                                                                                                                                                                                                                                                                                                                           | Fix forward.                                                                                                                                                                                                 |
| 11.2.9 | A   | **The cutover log comment** on #420 (section 8's rules): the commit, both deployment IDs, the export's name, SHA256, row counts and delete-by date, the step-log lines with 0056's SHA256, the suites' results and Nikhil's go-ahead.                                                                                                                                                                                                                                                                                                                                                                                                                                                     | One comment for staging.                                                                                                                                                                                                                                                                                                                                                               | Nothing secret, no token, no exported data.                                                                                                                                                                  |

### 11.3 Production, behind the production go-ahead after staging passes

| #      | Who | Step                                                                                                                                                                                                                                                         | It should show                                                                                                                       | If it doesn't                                                                                                                            |
| ------ | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 11.3.1 | N   | **The rollback target:** wizard `1-deploy-build.sh production`. Production's serving Better Auth deployment (on 2026-12-04, `dpl_8sm9QL8Gc1B6dBmVFiSgM8YFMJ45` on `41e2b23b`) recorded as the build's rollback target and tagged `inc7-rollback-production`. | The deployment ID and the tag.                                                                                                       | If it isn't the expected one, stop and find out why.                                                                                     |
| 11.3.2 | N   | **The same commit that passed staging,** deployed without the domain (same wizard; it refuses any other commit).                                                                                                                                             | A Ready deployment that serves no domain.                                                                                            | A failed build changes nothing.                                                                                                          |
| 11.3.3 | N   | **Checked, then promoted** (same wizard), as 11.2.3 and 11.2.4 on `app.uselane.app`.                                                                                                                                                                         | `/login` is Lane's form; `get-session` answers 200 with `null`.                                                                      | `vercel rollback <11.3.1's deployment ID>`.                                                                                              |
| 11.3.4 | N   | **The production check:** wizard `check-production.sh`. Sign in with Google, open Requests and a Request, Settings → Profile and Members, sign out; then `node scripts/cutover/kit.mts check-blanks production`.                                             | Each looks as it did on `41e2b23b`; `Check blanks: ok. No profile image, workspace logo or workspace metadata. Nothing was changed.` | A build problem: `vercel rollback <11.3.1's deployment ID>`. A #335 Q5 trigger caused by Better Auth itself: section 7.                  |
| 11.3.5 | N   | **Export, rehearse and apply:** wizard `2-export-rehearse-apply.sh production`, as 11.2.5 and 11.2.6 with `production`, only after 11.3.4 passed.                                                                                                            | `Apply: ok. <env> is at 0056. Next: state <env>.`, then `Latest migration: 0056`.                                                    | 11.5's stops. Once `apply production` has passed, the Clerk rollback has ended and the deployment rollback no longer works: fix forward. |
| 11.3.6 | N   | **The production check again:** `check-production.sh`.                                                                                                                                                                                                       | As 11.3.4.                                                                                                                           | Fix forward.                                                                                                                             |
| 11.3.7 | A   | **The cutover log comment** on #420, as 11.2.9, saying the Clerk rollback ended with production's 0056 and when.                                                                                                                                             | One comment for production.                                                                                                          | Nothing secret.                                                                                                                          |

### 11.4 The five deletions, each behind its own go-ahead, in #345 Q6's order

Each wizard records the before-state by name only (env names, DNS record names and targets, redirect URIs) in
`lane-build-notes/inc7/` before it changes anything, and never prints, logs or stores a value or secret.

| #      | Who | Step                                                                                                                                                                                                                                                                                                                                                                                                 | It should show                                                                                                                               | If it doesn't                                                                                                                                      |
| ------ | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| 11.4.1 | N   | **The `CLERK_*` and Clerk proxy env vars, on both Vercel projects:** wizard `d1-clerk-env-vars.sh`. It reads increment 6's recorded name lists, confirms them against what `vercel env list` shows for Production, Preview and Development, records the names it will remove, then removes each with `vercel env remove <name> --environment <environment> --yes`. No redeploy: no build reads them. | `vercel env list` shows no name containing `CLERK` on either project.                                                                        | A name the lists don't have: the wizard shows it by name and asks before removing it.                                                              |
| 11.4.2 | N   | **Sign-in check** on both environments: wizard `check-sign-in.sh staging`, then `check-sign-in.sh production`. Password, email code and Google.                                                                                                                                                                                                                                                      | All three sign in, on both.                                                                                                                  | Stop: the next deletion waits. Find what still depended on the name (the name list says what was removed) and put it back only if that is the fix. |
| 11.4.3 | N   | **The five Clerk CNAMEs** on `uselane.app` (Vercel DNS): wizard `d2-clerk-cnames.sh`. It lists `clerk`, `accounts`, `clkmail`, `clk._domainkey` and `clk2._domainkey` by name, type and target, records them, and removes only those five with `vercel dns remove <record ID> --yes`, after a yes for each.                                                                                          | `vercel dns list uselane.app` has none of the five; Resend's `mail` records and Vercel's own are as they were.                               | A record whose target isn't Clerk's is never removed: the wizard stops on it.                                                                      |
| 11.4.4 | N   | **Sign-in check** again on both environments, as 11.4.2.                                                                                                                                                                                                                                                                                                                                             | All three sign in, on both.                                                                                                                  | As 11.4.2.                                                                                                                                         |
| 11.4.5 | N   | **Clerk's Google redirect URIs:** wizard `d3-google-redirect-uris.sh`. In each Google Cloud project Lane used, every OAuth client's redirect URIs recorded, then each Clerk URI removed (`https://clerk.uselane.app/v1/oauth_callback`, and any `clerk` or `accounts.dev` one) and saved. Better Auth's `https://app.uselane.app/api/auth/callback/google` and staging's stay.                       | Each client keeps only Better Auth's redirect URIs; Google sign-in still works on both environments (it may take minutes to hours to apply). | Never delete a client here, and never remove a `/api/auth/callback/google` URI.                                                                    |
| 11.4.6 | N   | **The Clerk app, both instances at once:** wizard `d4-clerk-app.sh`. It records the app's name and its instances' names, then walks the deletion in Clerk's dashboard.                                                                                                                                                                                                                               | The app is gone from Clerk's dashboard, Development and Production instances with it.                                                        | If the dashboard offers no deletion for the app, the wizard says so and points at Clerk support; nothing else is deleted in its place.             |
| 11.4.7 | N   | **The Clerk account, last:** wizard `d5-clerk-account.sh`. A paid plan cancelled first, then the account deleted.                                                                                                                                                                                                                                                                                    | Signing in to Clerk's dashboard no longer works.                                                                                             | Stop if any application still exists in the account's workspaces: deleting the account deletes them too.                                           |
| 11.4.8 | A   | **The closing docs PR** (docs only): `AGENTS.md`, `PRODUCT.md`, `lane-roadmap.md`, `REQUIREMENTS.md`, ADR 0008 and this runbook record the date Clerk was retired, the end of the rollback and the end of the freeze, with a dated `docs/SESSION-STATE.md` entry.                                                                                                                                    | The freeze ends when it merges.                                                                                                              |                                                                                                                                                    |

Each deletion is recorded on #420 as it happens: its go-ahead, the names removed (never values), and the sign-in
checks' results.

All five were done on 2026-12-09: the env vars at 04:49Z, the CNAMEs at 05:03Z, the Google redirect URIs at 05:11Z
(none were left to remove), the Clerk app's Production instance at 05:18Z, and the Clerk account at 06:31:02Z.
Clerk's dashboard can't delete a whole app, so 11.4.6 deleted only the Production instance; the account's deletion
took the app "Lane" and its Development instance with it.

### 11.5 What the kit says about 0056

`0056` (`src/db/migrations/0056_drop_profile_avatar_url.sql`) drops `profiles.avatar_url` and nothing else, in its own
transaction with a lock timeout, as 0055. Its own guard raises, changing nothing, while any profile holds a value
that isn't null or blank. The kit applies it as it applied 0055: never by hand with psql.

- **`state <env>`** knows 0056 by its sign, the column's absence: `Latest migration: 0056` and `Missing: none` once
  it has run; before, `Latest migration: 0055` and 0056 among the missing. It still stops on a case-only duplicate
  email or a Stripe or Slack ID, because emptying would strand them. Increment 7 empties nothing, so 11.2 and 11.3
  read only those two lines, which `state` prints before any stop, and never its verdict.
- **`rehearse <env>`** restores the latest export into the throwaway copy and checks it, drills the rollback on the
  copy as the export was taken, then applies every migration the copy lacks, in order, and logs each file's SHA256
  by migration (`sha256` `"0055"` and `"0056"`, and since #544 `"0057"` to `"0060"`, then `"0061"`, then since #630 `"0062"` to `"0064"`, then since #661 `"0065"`, then since #668 `"0066"`, in the step log's rehearse
  line, `appliedToCopy` in its counts). Its lines, in order: `Rollback drill: restore the export into the copy and check it again: ok`,
  then `The export already has 0055.` (an export taken after 0055) and `Apply 0055 to the copy: ok`, then
  `Apply 0056 to the copy: ok` (or `The export already has 0056.` first, for an export taken after 0056). Since #544
  the kit goes on with `Apply <m> to the copy: ok` for each of 0057, 0058, 0059, 0060 and 0061, since #630 0062, 0063
  and 0064, since #661 0065, and since #668 0066, in that order, each after `The export already has <m>.` when the export already had it.
  - Pass: `Rehearse: ok. Every count and checksum matched <name>, the rollback drill emptied the copy and restored it to match again, and the copy reached <migration>. The copy and its folder are dropped.`
    `<migration>` is the last migration the kit knows: 0056 for increment 7's kit, 0060 since #544, 0061 since #544 part 4,
    0064 since #630, 0065 since #661, 0066 since #668. An export that still holds a Guest row fails at 0066:
    `FAILED: 0066 stopped at its first error and was rolled back, so the database is as it was. <psql error>`, where
    the psql error is 0066's own and names how many of each kind are left. Run the Guest delete script with `--delete`
    (copy its dry run's counts first), then export and rehearse again: `apply` needs a fresh export that passed a fresh rehearsal.
  - Stop: `Rehearse: stop. Nothing outside the throwaway copy was touched. Don't apply any of 0055–0066 until a rehearsal passes.`
    after `STOP: profiles.avatar_url holds a value in <n> row(s). 0056 drops the column only when every value is null or blank.`
    (the export holds a value: settle it with Nikhil, export again), `STOP: 0056 ran, but the copy still has profiles.avatar_url.`
    or, since #544, `STOP: <m> ran, but the copy doesn't have what it adds.` (the file isn't the one this runbook
    describes: stop and find out why).
- **`apply <env>`** applies the next migration the kit knows, one per run: at 0054 that is still 0055, with
  section 4.6's lines; at 0055 it is 0056; from 0056 on it is 0057, 0058, 0059, 0060, then 0061 (#544, below), then
  0062, 0063 and 0064 (#630, below), then 0065 (#661, below), then 0066 (#668, below). For 0056
  it first checks that the latest export passed a rehearsal that recorded this 0056's SHA256, then counts the
  profiles that hold an `avatar_url`, then runs the file through psql with `ON_ERROR_STOP`. Every 0056 line in the step log has its time, result, `counts.migration` `"0056"` and the file's
  SHA256 under its migration (`sha256` `"0056"`), as in rehearse's and restore's lines; an 0055 line has `"0055"`.
  Lines logged before increment 7 keep 0055's under `sha256.migration`.
  - Before it runs: `Applying 0056 to <env> (rehearsed on <name>).`
  - Pass: `Apply: ok. <env> is at 0056. Next: state <env>.` The next run applies 0057, never 0056 again.
  - Stop, nothing changed: `Apply: stop. 0056 didn't run. Nothing was changed.` after
    `STOP: The latest export of <env> (<name>) hasn't passed a rehearsal with this 0056. Run rehearse <env> first.`,
    `STOP: There is no export of <env>. Run export <env>, then rehearse <env>, first.` or
    `STOP: profiles.avatar_url holds a value in <n> row(s). 0056 drops the column only when every value is null or blank.`
    The count is all it says: never which rows or what they hold, so the line is safe to paste into the cutover log.
  - Failed, rolled back whole: `FAILED: 0056 stopped at its first error and was rolled back, so the database is as it was. <psql error>`
    or `FAILED: psql finished, but profiles still has avatar_url.`
  - **From 0056 on (#544)**, each run applies the first of 0057, 0058, 0059, 0060 and 0061 the database lacks, the same
    way: only after a passing rehearsal of the latest export that recorded that file's SHA256, then through psql
    with `ON_ERROR_STOP`, in the file's own transaction with a lock timeout. Its step-log line has
    `counts.migration` and the file's SHA256 under the migration, as 0056's. 0057–0059 change no rows; 0060
    archives starter metrics, so the export before it is its rollback. 0061 (#544 part 4) drops the two-argument
    `request_measurement_ready(jsonb, text)`; it changes no rows, but a build before #523 can't pick up a Request on
    it, so it ends the deployment rollback to those builds.
    - Before 0057: `0057 changes no rows. Its unique (id, request_id) builds an index over request_attachments' <n> row(s).`
    - Before 0060, by the migration's own selection, run in a transaction that is rolled back:
      `0060 would archive <n> starter metric(s) that no Request uses and no one renamed, in <k> workspace(s).`, then
      one line per workspace, its ID and how many.
    - Before 0061: `0061 changes no rows. Once it has run, a build before #523 can't pick up a Request: roll the deployment back only to #523's build or later.`
    - Then: `Applying <migration> to <env> (rehearsed on <name>).`
    - Pass: `Apply: ok. <env> is at 0057. Next: apply <env>.`, the same for 0058, 0059, 0060 and 0061, then 0062–0064
      below.
    - Stop, nothing changed, after the same `STOP:` line as 0056's naming that migration:
      `Apply: stop. 0057 didn't run. Nothing was changed.`, `Apply: stop. 0058 didn't run. Nothing was changed.`,
      `Apply: stop. 0059 didn't run. Nothing was changed.`, `Apply: stop. 0060 didn't run. Nothing was changed.` or
      `Apply: stop. 0061 didn't run. Nothing was changed.`
    - Failed, rolled back whole: `FAILED: <migration> stopped at its first error and was rolled back, so the database is as it was. <psql error>`,
      `FAILED: psql finished, but <env> doesn't have what <migration> adds.` or, before 0060 runs,
      `FAILED: 0060 no longer selects its starter metrics as the kit reads them. Nothing was applied.`
  - **From 0061 on (#630)**, each run applies the first of 0062, 0063 and 0064 the database lacks, the same way as
    0057–0061. They are Notifications' (spec #620): 0062 adds each Request's subscriber list, subscribes the people
    already on every Request once, and adds the trigger that subscribes whoever files one; 0063 adds six Inbox kinds;
    0064 adds Settings → Notifications' four columns to `delivery_preferences` and sets each Slack row's return channel
    to Slack. The build before #630 runs on all three, so the deployment can roll back past them; the export before
    0062 is the rollback for its rows and 0064's.
    - Before 0062: `0062 subscribes, once, the people already on each of <n> Request(s): the Requester, a Guest submitter, whoever picked it up, member Reviewers and commenters.`
    - Before 0064: `0064 keeps each saved Where: <e> Email, <s> Slack, <o> Off. Off now sends nothing, Result due included, and returns to Email when switched back on.`
    - Then: `Applying <migration> to <env> (rehearsed on <name>).`
    - Pass: `Apply: ok. <env> is at 0062. Next: apply <env>.`, the same for 0063 and 0064, then 0065 below.
    - Stop, nothing changed, after the same `STOP:` line as 0056's naming that migration:
      `Apply: stop. 0062 didn't run. Nothing was changed.`, `Apply: stop. 0063 didn't run. Nothing was changed.` or
      `Apply: stop. 0064 didn't run. Nothing was changed.`
    - Failed, rolled back whole: as 0057–0061's.
  - **From 0064 on (#661)**, a run applies 0065 the same way. It lets an action subscribe a Viewer, as it does an
    Admin or Member (spec #660), by changing `subscribe_to_request`. It changes no rows and subscribes nobody for
    earlier comments or mentions, and the build before #661 runs on it, so the deployment can roll back past it.
    - Then: `Applying 0065 to <env> (rehearsed on <name>).`
    - Pass: `Apply: ok. <env> is at 0065. Next: apply <env>.`, then 0066 below.
    - Stop, nothing changed, after the same `STOP:` line as 0056's naming 0065:
      `Apply: stop. 0065 didn't run. Nothing was changed.`
    - Failed, rolled back whole: as 0057–0061's.
  - **From 0065 on (#668)**, a run applies 0066 the same way. It drops the Guest-only schema (spec #660, "Migration
    B"): `requests.guest_submission`, `taken_on_by` and `taken_on_at` with their checks, index and triggers, and the
    Guest branches of the subscription functions, and a check on `notifications` refuses the two Guest kinds. It
    deletes no rows, but refuses while any Guest submission, Guest member or Guest invitation is left. The order in
    each environment is spec #660's rollout: (1) the Guest delete script (`scripts/guests/README.md`), as a dry run
    and then with `--delete`; (2) deploy the code without Guest; (3) export, rehearse and apply 0066. Copy the dry
    run's counts somewhere before `--delete`: nothing stores them, and once the rows are gone nothing can count them
    again. A build before #664 reads the columns 0066 drops, so it ends the deployment rollback to those builds.
    - Before it: `0066 deletes no rows. Guest rows left, which stop it at anything but 0: <s> Guest submission(s), <m> Guest member(s), <i> Guest invitation(s).`,
      then `Once 0066 has run, a build before #664 can't run on the schema: roll the deployment back only to #664's build or later.`
    - Then: `Applying 0066 to <env> (rehearsed on <name>).`
    - Pass: `Apply: ok. <env> is at 0066. Next: state <env>.` At 0066: `<env> is already at 0066. Nothing was changed.`
    - Stop, nothing changed, after the same `STOP:` line as 0056's naming 0066:
      `Apply: stop. 0066 didn't run. Nothing was changed.`
    - Failed, rolled back whole: as 0057–0061's. A Guest row made since the export fails it the same way as in
      rehearse: run the Guest delete script with `--delete`, then export, rehearse and apply again. The deletion
      changes rows, so the export taken before it no longer matches the database and its rehearsal no longer counts:
      `apply` runs only after a fresh export has passed a fresh rehearsal.
- **`restore <env>`** refuses a database at 0056 before reading the export or emptying anything:
  `STOP: <env> is at 0056, and the Clerk rollback ended with 0056: the Clerk build can't run on this schema. Fix forward.`
  then `Restore: stop. Nothing was emptied or restored.`
- `export`, `schema-diff`, `check-writes`, `empty`, `empty-bucket`, `check-zero` and `check-blanks` are as they were.

### 11.6 The wizards

In `/Users/nikhilsharma/Documents/Work/lane-build-notes/inc7/wizards/`; run each with `bash <file> [env]`. They keep
non-secret values (commits, deployment IDs and URLs, times) in `lane-build-notes/inc7/retirement-record.env` and
each before-state in its own names file beside it. None prints, logs or stores a secret: the kit asks for its own.

| Wizard                             | Step                         |
| ---------------------------------- | ---------------------------- |
| `1-deploy-build.sh <env>`          | 11.2.1–11.2.4, 11.3.1–11.3.3 |
| `2-export-rehearse-apply.sh <env>` | 11.2.5, 11.2.6, 11.3.5       |
| `3-staging-suites.sh`              | 11.2.7, 11.2.8               |
| `check-production.sh`              | 11.3.4, 11.3.6               |
| `d1-clerk-env-vars.sh`             | 11.4.1                       |
| `check-sign-in.sh <env>`           | 11.4.2, 11.4.4               |
| `d2-clerk-cnames.sh`               | 11.4.3                       |
| `d3-google-redirect-uris.sh`       | 11.4.5                       |
| `d4-clerk-app.sh`                  | 11.4.6                       |
| `d5-clerk-account.sh`              | 11.4.7                       |

### 11.7 Facts increment 7 relies on

Fetched 2026-12-05; each wizard cites the page it was checked against.

- Vercel: [`vercel env`](https://vercel.com/docs/cli/env) (`vercel env list --environment <environment>`;
  `vercel env remove <name> --environment <environment>`, `--yes` skips the prompt);
  [managing environment variables](https://vercel.com/docs/environment-variables/managing-environment-variables)
  (changes apply only to new deployments; the three dots beside a name edit or delete it);
  [`vercel dns`](https://vercel.com/docs/cli/dns) (`vercel dns list <domain>`, `vercel dns remove <record ID>`, which
  asks first unless `--yes`); [managing DNS records](https://vercel.com/docs/domains/managing-dns-records) (Domains →
  the domain → DNS Records; ⋮ → Delete; default records can't be removed).
- Google: [manage OAuth clients](https://support.google.com/cloud/answer/15549257) (the Google Auth Platform Clients
  page; "It may take 5 minutes to a few hours for changes made to these settings to take effect"; a deleted client
  can be restored within 30 days). It doesn't describe removing one redirect URI; the wizard walks the client's page
  as it is and saves.
- Clerk: [Dashboard overview](https://clerk.com/docs/guides/dashboard/overview) ("Delete your account": cancel the
  plan first; select your avatar → Manage account → Security → Delete account; deleting the account deletes the
  applications in any workspace where you're the only member, with their users; an application's Settings page has a
  Danger zone). Clerk's docs don't describe deleting a single application; the wizard uses what the application's
  Settings page offers, or Clerk support (https://clerk.com/contact/support).
