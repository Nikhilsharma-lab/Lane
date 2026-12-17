# Account deletion: delete one person's account

> **For agentic workers:** This is an operating procedure. It authorizes nothing by itself. Every production write below needs Nikhil's explicit go-ahead for that run, and the SQL is a template with placeholders, never a script to execute unattended.

## 3. Procedure: delete one person's account

Steps marked **[N: authorize]** are production writes.

### 3.1 Receive and verify

- [ ] The request arrives at `support@` (plan §6.1, H3) from the email address on the account, or from a signed-in session. Reply within 3 working days acknowledging it and stating the 30-day window (section 7).
- [ ] Record: the person's Lane id (from `find-person`), the email, the date received. Keep the record outside the repo.
- [ ] Look up what the person touched, read-only, with a session-mode connection string pasted into the shell for this run only (never into an env file; see the runbook, section 2):

All SQL below is written for `psql -X -v ON_ERROR_STOP=1`. Set the variables once; `:'person_id'` then expands to a correctly quoted literal everywhere.

```
\set person_email REPLACE_ME
\set person_id REPLACE_ME
```

```sql
-- step: find-person
SELECT id, full_name, email FROM public.profiles WHERE lower(email) = lower(:'person_email');  -- expect one row; its id is person_id
```

```sql
-- step: look-up
SELECT 'requests_created', count(*) FROM public.requests WHERE created_by = :'person_id' UNION ALL
SELECT 'requests_assigned', count(*) FROM public.requests WHERE assigned_to = :'person_id' UNION ALL
SELECT 'comments', count(*) FROM public.comments WHERE author_id = :'person_id' UNION ALL
SELECT 'attachments', count(*) FROM public.request_attachments WHERE uploaded_by = :'person_id' UNION ALL
SELECT 'projects', count(*) FROM public.projects WHERE created_by = :'person_id' UNION ALL
SELECT 'workspaces', count(*) FROM public.member WHERE user_id = :'person_id' UNION ALL
SELECT 'pending_invitations_sent', count(*) FROM public.invitation WHERE inviter_id = :'person_id' AND status = 'pending' UNION ALL
SELECT 'notifications_received', count(*) FROM public.notifications WHERE user_id = :'person_id' UNION ALL
SELECT 'notifications_as_actor', count(*) FROM public.notifications WHERE actor_id = :'person_id' UNION ALL
SELECT 'reviews_named_in', count(*) FROM public.requests
  WHERE design_reviews::text LIKE '%' || :'person_id' || '%';

-- Workspaces they created whose Free Requests were never decided (no allowance_key, or no workspace_billing row yet).
-- Expect no rows.
SELECT o.id, o.name FROM public.organizations o
WHERE o.owner_id = :'person_id'
  AND NOT EXISTS (SELECT 1 FROM public.workspace_billing b WHERE b.org_id = o.id AND b.allowance_key IS NOT NULL);
```

- [ ] If the second query lists a workspace, stop. Lane decides Free Requests from the creator's address, so once 3.3 replaces it Lane would decide them from the placeholder, as a company domain called `deleted.invalid`. **[N: authorize]** Decide each one first, while the address is still on the profile: `decideFreeRequests({ orgId })` (`src/lib/billing-free-requests.ts`) does it. Run `look-up` again, and go on when the second query lists none.

### 3.2 Workspaces they are the only Admin of **[N: authorize]**

A workspace always keeps an Admin (#333 Q4), and 3.3 doesn't check. Look first:

```sql
-- step: only-admin
SELECT o.id, o.name,
  (SELECT count(*) FROM public.member other WHERE other.organization_id = o.id AND other.user_id <> m.user_id) AS other_people
FROM public.member m
JOIN public.organizations o ON o.id = m.organization_id
WHERE m.user_id = :'person_id' AND m.role = 'admin'
  AND NOT EXISTS (
    SELECT 1 FROM public.member other_admin
    WHERE other_admin.organization_id = o.id AND other_admin.user_id <> m.user_id AND other_admin.role = 'admin'
  );
```

- [ ] For each workspace other people still use, ask the person to make someone else an Admin in Settings → Members before going on. If they can't, agree with the workspace's people who it is, `\set org_id` and `\set new_admin_id`, and run:

```sql
-- step: make-admin
UPDATE public.member SET role = 'admin' WHERE organization_id = :'org_id' AND user_id = :'new_admin_id';  -- expect UPDATE 1
```

- [ ] For each workspace nobody else is in, ask whether it should be deleted too (section 4, before this account). Otherwise nobody can open it again.
- [ ] Run `only-admin` again. Go on when every row left has no other people.
- [ ] If they sent pending invitations, tell each workspace's other Admins: those links stop working, and the people need inviting again.

### 3.3 Delete the account and anonymise the profile **[N: authorize]**

One transaction, with the same variables. The tombstone keeps the person's opaque id as its key because every FK points at it; the id is not personal data by itself.

```sql
-- step: delete-person
BEGIN;
SET LOCAL lock_timeout = '5s';

-- 1. Hold the profile while its rows go. Expect one row.
SELECT id FROM public.profiles WHERE id = :'person_id' FOR UPDATE;

-- 2. Every device, every sign-in method, every membership.
DELETE FROM public.session WHERE user_id = :'person_id';
DELETE FROM public.account WHERE user_id = :'person_id';
DELETE FROM public.member WHERE user_id = :'person_id';

-- 3. Invitations to their address, answered or not, and the pending ones they sent.
DELETE FROM public.invitation
WHERE lower(email) = (SELECT lower(email) FROM public.profiles WHERE id = :'person_id')
   OR (inviter_id = :'person_id' AND status = 'pending');

-- 4. Codes stored for their address: sign-up, sign-in and reset.
DELETE FROM public.verification v
USING public.profiles p
WHERE p.id = :'person_id'
  AND v.identifier IN ('email-verification-otp-' || lower(p.email), 'sign-in-otp-' || lower(p.email), 'forget-password-otp-' || lower(p.email));

-- 5. Their notifications and their own settings, in every workspace: how Needs-you items reach them, their first-run
--    guide, their saved views (a view has a typed name), the Standard metrics they switched off, the record of
--    what was sent to them and the Requests they're subscribed to. The profile stays, so the CASCADEs do not fire;
--    delete explicitly.
DELETE FROM public.notifications WHERE user_id = :'person_id' OR actor_id = :'person_id';
DELETE FROM public.delivery_preferences WHERE user_id = :'person_id';
DELETE FROM public.first_run_progress WHERE user_id = :'person_id';
DELETE FROM public.saved_views WHERE owner_id = :'person_id';
DELETE FROM public.standard_metrics_switched_off WHERE user_id = :'person_id';
DELETE FROM public.delivery_log WHERE user_id = :'person_id';
DELETE FROM public.request_subscriptions WHERE user_id = :'person_id';

-- 6. Open assignments: unassign so the Request can be picked up by someone else.
UPDATE public.requests SET assigned_to = NULL
WHERE assigned_to = :'person_id' AND status <> 'done';

-- 7. Name snapshots inside design reviews (0018): requestedBy, reviewers[], withdrawal.by.
--    Order is preserved. design_review_version is bumped so a stale client save (which carries
--    the old names in memory) is rejected by the conditional version update instead of winning.
UPDATE public.requests
SET design_reviews = (
      SELECT coalesce(jsonb_agg(
        review
        || jsonb_build_object('requestedBy',
             CASE WHEN review->'requestedBy'->>'id' = :'person_id'
                  THEN jsonb_build_object('id', :'person_id', 'name', 'Former member')
                  ELSE review->'requestedBy' END)
        || jsonb_build_object('reviewers',
             (SELECT coalesce(jsonb_agg(
                CASE WHEN r->>'id' = :'person_id'
                     THEN jsonb_build_object('id', :'person_id', 'name', 'Former member')
                     ELSE r END ORDER BY r_ord), '[]'::jsonb)
              FROM jsonb_array_elements(review->'reviewers') WITH ORDINALITY AS rs(r, r_ord)))
        || CASE WHEN review->'withdrawal'->'by'->>'id' = :'person_id'
                THEN jsonb_build_object('withdrawal',
                       review->'withdrawal'
                       || jsonb_build_object('by', jsonb_build_object('id', :'person_id', 'name', 'Former member')))
                ELSE '{}'::jsonb END
        ORDER BY review_ord), '[]'::jsonb)
      FROM jsonb_array_elements(design_reviews) WITH ORDINALITY AS reviews(review, review_ord)
    ),
    design_review_version = design_review_version + 1
WHERE design_reviews::text LIKE '%' || :'person_id' || '%';

-- 8. Their name as a Reviewer, on the Request and in the history of its reviews. Other people's entries stay as they
--    are. The Requests are held first, as saving a review holds them, so no review being saved writes the name back.
SELECT r.id FROM public.requests r
WHERE EXISTS (SELECT 1 FROM public.request_agreements a WHERE a.org_id = r.org_id AND a.request_id = r.id
        AND jsonb_path_exists(a.reviewers, '$[*] ? (@.nominee.userId == $id)', jsonb_build_object('id', :'person_id')))
   OR EXISTS (SELECT 1 FROM public.request_agreement_events e WHERE e.org_id = r.org_id AND e.request_id = r.id
        AND jsonb_path_exists(e.payload, '$.*.reviewers[*] ? (@.nominee.userId == $id)', jsonb_build_object('id', :'person_id')))
ORDER BY r.id
FOR UPDATE;

UPDATE public.request_agreements
SET reviewers = (
  SELECT jsonb_agg(CASE WHEN reviewer->'nominee'->>'userId' = :'person_id'
      THEN reviewer || jsonb_build_object('displayNameAtSelection', 'Former member') ELSE reviewer END ORDER BY ord)
  FROM jsonb_array_elements(reviewers) WITH ORDINALITY AS listed(reviewer, ord))
WHERE jsonb_path_exists(reviewers, '$[*] ? (@.nominee.userId == $id)', jsonb_build_object('id', :'person_id'));

ALTER TABLE public.request_agreement_events DISABLE TRIGGER protect_agreement_events;
UPDATE public.request_agreement_events
SET payload = payload || (
  SELECT coalesce(jsonb_object_agg(side.key, side.value || jsonb_build_object('reviewers', (
      SELECT coalesce(jsonb_agg(CASE WHEN reviewer->'nominee'->>'userId' = :'person_id'
          THEN reviewer || jsonb_build_object('displayNameAtSelection', 'Former member') ELSE reviewer END ORDER BY ord), '[]'::jsonb)
      FROM jsonb_array_elements(side.value->'reviewers') WITH ORDINALITY AS listed(reviewer, ord)))), '{}'::jsonb)
  FROM jsonb_each(payload) AS side
  WHERE side.key IN ('before', 'after') AND jsonb_typeof(side.value->'reviewers') = 'array')
WHERE jsonb_path_exists(payload, '$.*.reviewers[*] ? (@.nominee.userId == $id)', jsonb_build_object('id', :'person_id'));
ALTER TABLE public.request_agreement_events ENABLE TRIGGER protect_agreement_events;

-- 9. Their personal address as a Free Requests key, written as `allowanceKeyOf` (src/lib/free-request-rules.ts) writes
--    it. Every row with the key gets the same placeholder, so counts and sharing stay. A company domain has no "@" and
--    never matches. A key another account that stays still shares (a plus-address or, at Gmail, a dotted form of the
--    same mailbox) is that account's too, and stays. The allowance is held first, as creating a Request holds it.
SELECT allowance_key FROM public.free_request_allowances
WHERE allowance_key = (SELECT CASE WHEN domain IN ('gmail.com', 'googlemail.com') THEN replace(mailbox, '.', '') || '@gmail.com' ELSE mailbox || '@' || domain END
      FROM (SELECT split_part(split_part(address, '@', 1), '+', 1) AS mailbox, split_part(address, '@', 2) AS domain
            FROM (SELECT lower(trim((SELECT email FROM public.profiles WHERE id = :'person_id'))) AS address) given) parts)
FOR UPDATE;

ALTER TABLE public.workspace_billing DISABLE TRIGGER protect_workspace_billing;
WITH person_key AS MATERIALIZED (
  SELECT (SELECT CASE WHEN domain IN ('gmail.com', 'googlemail.com') THEN replace(mailbox, '.', '') || '@gmail.com' ELSE mailbox || '@' || domain END
      FROM (SELECT split_part(split_part(address, '@', 1), '+', 1) AS mailbox, split_part(address, '@', 2) AS domain
            FROM (SELECT lower(trim((SELECT email FROM public.profiles WHERE id = :'person_id'))) AS address) given) parts) AS old_key,
    'former-member-' || gen_random_uuid() || '@deleted.invalid' AS new_key
), replaced AS MATERIALIZED (
  SELECT old_key, new_key FROM person_key
  WHERE NOT EXISTS (
    SELECT 1 FROM public.profiles other,
      LATERAL (SELECT lower(trim(other.email)) AS address) given,
      LATERAL (SELECT split_part(split_part(address, '@', 1), '+', 1) AS mailbox, split_part(address, '@', 2) AS domain) parts
    WHERE other.id <> :'person_id'
      AND CASE WHEN domain IN ('gmail.com', 'googlemail.com') THEN replace(mailbox, '.', '') || '@gmail.com' ELSE mailbox || '@' || domain END = person_key.old_key)
), allowances AS (
  UPDATE public.free_request_allowances a SET allowance_key = replaced.new_key FROM replaced WHERE a.allowance_key = replaced.old_key
)
UPDATE public.workspace_billing b SET allowance_key = replaced.new_key FROM replaced WHERE b.allowance_key = replaced.old_key;
ALTER TABLE public.workspace_billing ENABLE TRIGGER protect_workspace_billing;

-- 10. The profile becomes a tombstone. updated_at moves by trigger (set_updated_at_profiles).
UPDATE public.profiles
SET full_name = 'Former member', email = 'former-member-' || id || '@deleted.invalid', email_verified = false, last_workspace_id = NULL
WHERE id = :'person_id';

-- 11. Look before commit: "Former member" and the placeholder.
SELECT id, full_name, email FROM public.profiles WHERE id = :'person_id';

COMMIT;
```

**A shared Free Requests key stays.** Plus-addresses share their mailbox's Free Requests key, and at Gmail dotted forms do too: `name+test@gmail.com` and `na.me@gmail.com` are both `name@gmail.com`. Statement 9 now skips a key another account still shares, so the remaining person's workspaces keep it; say so in the section 8 line ("Free Requests key kept (shared)").

Rehearse statement 7 on staging (`jznepeqghjixcrpuddym`) against a Request with a review round before the first production use. The JSON shape is fixed by `src/lib/request-review.ts:3-9`; `requests_design_reviews_check` (array) and `requests_design_review_version_check` (`>= 0`) must still pass, and the review panel must still render that Request.

### 3.4 Check

Run after the commit. Expect 0 in every row; if not, run 3.3 again, then this again. The Free Requests row counts the key only when no account that stays shares it: a shared key is kept, so 0 there too.

```sql
-- step: check-person
SELECT 'sessions' AS what, count(*) AS left_over FROM public.session WHERE user_id = :'person_id' UNION ALL
SELECT 'sign-in methods', count(*) FROM public.account WHERE user_id = :'person_id' UNION ALL
SELECT 'memberships', count(*) FROM public.member WHERE user_id = :'person_id' UNION ALL
SELECT 'pending invitations', count(*) FROM public.invitation
  WHERE lower(email) = lower(:'person_email') OR (inviter_id = :'person_id' AND status = 'pending') UNION ALL
SELECT 'stored codes', count(*) FROM public.verification
  WHERE identifier IN ('email-verification-otp-' || lower(:'person_email'), 'sign-in-otp-' || lower(:'person_email'), 'forget-password-otp-' || lower(:'person_email')) UNION ALL
SELECT 'profiles with the address', count(*) FROM public.profiles WHERE lower(email) = lower(:'person_email') UNION ALL
SELECT 'notifications', count(*) FROM public.notifications WHERE user_id = :'person_id' OR actor_id = :'person_id' UNION ALL
SELECT 'design reviews still naming them', count(*) FROM public.requests
  WHERE design_reviews::text LIKE '%' || :'person_id' || '%' AND design_reviews::text NOT LIKE '%Former member%' UNION ALL
SELECT 'reviews still naming them',
  (SELECT count(*) FROM public.request_agreements WHERE jsonb_path_exists(reviewers,
    '$.** ? (@.nominee.userId == $id && @.displayNameAtSelection != "Former member")', jsonb_build_object('id', :'person_id')))
  + (SELECT count(*) FROM public.request_agreement_events WHERE jsonb_path_exists(payload,
    '$.** ? (@.nominee.userId == $id && @.displayNameAtSelection != "Former member")', jsonb_build_object('id', :'person_id'))) UNION ALL
SELECT 'Free Requests keys with the address',
  CASE WHEN EXISTS (
    SELECT 1 FROM public.profiles other,
      LATERAL (SELECT lower(trim(other.email)) AS address) given,
      LATERAL (SELECT split_part(split_part(address, '@', 1), '+', 1) AS mailbox, split_part(address, '@', 2) AS domain) parts
    WHERE other.id <> :'person_id'
      AND CASE WHEN domain IN ('gmail.com', 'googlemail.com') THEN replace(mailbox, '.', '') || '@gmail.com' ELSE mailbox || '@' || domain END = address_key)
  THEN 0 ELSE
  (SELECT count(*) FROM public.workspace_billing WHERE allowance_key = address_key)
  + (SELECT count(*) FROM public.free_request_allowances WHERE allowance_key = address_key) END
  FROM (SELECT (SELECT CASE WHEN domain IN ('gmail.com', 'googlemail.com') THEN replace(mailbox, '.', '') || '@gmail.com' ELSE mailbox || '@' || domain END
      FROM (SELECT split_part(split_part(address, '@', 1), '+', 1) AS mailbox, split_part(address, '@', 2) AS domain
            FROM (SELECT lower(trim(:'person_email')) AS address) given) parts) AS address_key) keyed UNION ALL
SELECT 'protections switched off', 2 - count(*) FROM pg_trigger
  WHERE tgenabled = 'O' AND ((tgrelid = 'public.request_agreement_events'::regclass AND tgname = 'protect_agreement_events')
    OR (tgrelid = 'public.workspace_billing'::regclass AND tgname = 'protect_workspace_billing'));
```

### 3.5 Storage (only if the section 6 decision says attachments go too)

Default: attachments the person uploaded stay with their Request. If Nikhil decides otherwise for a given request, remove the objects then the rows, in that order (the same order `attachment-actions.ts:378-388` uses):

```sql
SELECT storage_path FROM public.request_attachments WHERE uploaded_by = :'person_id';
```

Remove each path from `request-attachments` in Dashboard → Storage, or with `createServiceClient().storage.from("request-attachments").remove([...paths])` (`src/lib/supabase/admin.ts`). Then:

```sql
DELETE FROM public.request_attachments WHERE uploaded_by = :'person_id';
```

### 3.6 Bug reports **[N: authorize]**

Always, whatever section 6 decided: the privacy policy promises that account deletion deletes the person's Bug reports and their screenshots. Each report is an issue in the private `Nikhilsharma-lab/lane-bug-reports` that names its reporter's email, with its screenshots under `bug-reports/<report-id>/` in that environment's bucket (`where-data-lives.md` 1.3). Use the email recorded in 3.1, which 3.3 replaced on the profile. With production's two values in `.env.bug-reports-production.local` (`docs/operations/bug-reports.md`, "Deleting reports"):

- [ ] `node scripts/bug-reports/delete-reports.mts --env .env.bug-reports-production.local --email <email>` lists every report filed with that address, open or closed, and its screenshots. Check the list, then run it again with `--delete` and type `production`.
- [ ] If the person also used Lane Staging, do the same with `--env .env.staging.local`. Delete the production env file afterwards.
- [ ] Run the dry run once more: it lists none. Note the count in section 8's line ("3 Bug reports deleted").

### 3.7 Close

- [ ] Reply to the person: account deleted on `<date>`; contributions kept anonymised (or deleted, per the decision); Bug reports and their screenshots deleted; backup copies expire within 28 days.
- [ ] Note the completion date in the record from 3.1. Keep the record for the retention period the advice in plan §6.1 (DPDP/GDPR) recommends, then delete it.
