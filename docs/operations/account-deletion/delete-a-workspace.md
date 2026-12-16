# Account deletion: delete a whole workspace

> **For agentic workers:** This is an operating procedure. It authorizes nothing by itself. Every production write below needs Nikhil's explicit go-ahead for that run, and the SQL is a template with placeholders, never a script to execute unattended.

## 4. Procedure: delete a whole workspace

Requested by an Admin of that workspace.

- [ ] Find the workspace and check the requester is one of its Admins:

```sql
-- step: find-workspace
SELECT o.id, o.name, (SELECT count(*) FROM public.member people WHERE people.organization_id = o.id) AS people
FROM public.member m
JOIN public.profiles p ON p.id = m.user_id
JOIN public.organizations o ON o.id = m.organization_id
WHERE lower(p.email) = lower(:'person_email') AND m.role = 'admin';
```

- [ ] **[N: authorize]** `\set org_id` and delete the row. The cascades do the rest: its Requests and everything on them, Projects, members, invitations, settings and billing state. Two triggers refuse to delete a released or Closed Request (`0029`, `0031`), so the transaction turns them off and on again. Writing Requests waits, in every workspace, while it runs; a failure rolls everything back, the triggers included.

```sql
-- step: delete-workspace
BEGIN;
SET LOCAL lock_timeout = '5s';
SELECT 'requests', count(*) FROM public.requests WHERE org_id = :'org_id';  -- for the record
ALTER TABLE public.requests DISABLE TRIGGER protect_request_release, DISABLE TRIGGER protect_request_closure;
DELETE FROM public.organizations WHERE id = :'org_id';  -- expect DELETE 1
ALTER TABLE public.requests ENABLE TRIGGER protect_request_release, ENABLE TRIGGER protect_request_closure;
COMMIT;
```

- [ ] Check, after the commit:

```sql
-- step: check-workspace
SELECT
  (SELECT count(*) FROM public.organizations WHERE id = :'org_id') AS workspaces,  -- expect 0
  (SELECT count(*) FROM public.requests WHERE org_id = :'org_id') AS requests,  -- expect 0
  (SELECT count(*) FROM pg_trigger WHERE tgrelid = 'public.requests'::regclass AND tgenabled = 'O'
    AND tgname IN ('protect_request_release', 'protect_request_closure')) AS protections_on;  -- expect 2
```

- [ ] **[N: authorize]** Storage: delete the folder `<org_id>/` in bucket `request-attachments` (Dashboard → Storage), or list and remove with the service client. The database rows are already gone, so every object under that prefix is orphaned. Look again the next day: an upload already under way can still land.
- [ ] Bug reports stay: each belongs to the person who sent it, not to the workspace, which never saw it. A report in `Nikhilsharma-lab/lane-bug-reports` still names the workspace until it goes, 60 to 90 days after it closes (`docs/operations/bug-reports.md`, "Deleting reports") or with its reporter's account (3.6). Tell a member who asks for their own deletion that it takes their reports too. Never delete by `--email` for a workspace: that takes the person's reports from every workspace.
- [ ] Its people stay signed in. Their next page opens another of their workspaces, or Onboarding.
- [ ] Profiles are not per-workspace. Members who belong to no other workspace keep a profile row (name, email) until they delete their account. Tell the requester that members' accounts are separate and each person can ask for their own deletion.
