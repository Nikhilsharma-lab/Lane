# Deleting today's Guests

A one-off from [Spec: the Viewer is the one free role, and Guest retires](https://github.com/Nikhilsharma-lab/Lane/issues/660)
(#662). It deletes every Guest membership, every Guest invitation, every Guest submission (waiting, taken on,
released or Closed) with its Follow-ups and their attachment files, and each Guest's saved views, notification
settings, first-run progress, subscriptions and notifications in that workspace. Profiles and accounts, Projects,
Viewers and Free Request counts stay. The deletion is `delete-guests.sql`; the test setup loads the same file before
0066, the migration that drops the Guest-only schema (#668), which refuses while any Guest row is left.

The order in each environment, Lane Staging first and then production (spec #660, "Rollout"):

1. Run this script as a dry run, check the counts, then run it with `--delete`.
2. Deploy the code without Guest.
3. Take and verify an export, rehearse it, and apply 0066 through the cutover kit
   (`docs/operations/better-auth-cutover.md`). If a Guest row appeared since step 1, the rehearsal or 0066 refuses:
   run this script again, then take a fresh export and rehearse it before `apply`. The export from before the
   deletion no longer matches the database.

Run after 0066, it says there is nothing to delete. Run from the repository root.

## The env file

One file per environment, git-ignored, holding:

- `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SECRET_KEY`: the project's URL and secret key. The project decides the
  environment; any other project is refused.
- `DATABASE_URL`: that project's session connection string (port 5432, database `postgres`), copied from Supabase.
  `.env.staging.local` already has Lane Staging's as `STAGING_DATABASE_URL`, which the script also reads. A
  connection string for the other environment, or the transaction pooler (port 6543), is refused.

For production, put its three values in `.env.guests-production.local` (a name Next never loads) and delete the
file afterwards.

## Dry run

```
node scripts/guests/delete-guests.mts --env .env.staging.local
```

It prints, per workspace, how many Guests, Guest invitations, Guest submissions by state, Follow-ups, attachment files
and personal rows a run would delete. It changes nothing.

Copy these counts somewhere before you run `--delete`. Nothing stores them, and once the rows are gone no run can
count them again.

## Delete

```
node scripts/guests/delete-guests.mts --env .env.staging.local --delete
```

It prints the same counts and asks you to type the environment's name (`staging` or `production`). Then it removes the
attachment files from Storage, then deletes the rows in one transaction, with the guards on released and Closed
Requests switched off only inside it. Last, it counts again and says whether anything is left.

If it stops part way, run it again: every step is safe to repeat. Files already removed are no error, and a failed
transaction deletes no row. A second run that finds nothing says so and asks nothing.

Exit codes: 0 done or a dry run; 1 something is left or it failed; 2 refused, nothing touched.
