-- #662 (spec #660, "The delete script"): deletes today's Guests and everything they filed, in one transaction.
-- scripts/guests/delete-guests.mts runs it after removing the Requests' attachment files from Storage; the test setup
-- loads it before 0066, the migration that drops the Guest-only schema (#668), which refuses while any Guest row is
-- left.
-- It is plain SQL for psql -f and for the Postgres client alike: no psql variables or meta-commands.
-- Safe to repeat: a second run finds nothing and changes nothing. That holds after 0066 too: guest_submission is read
-- from the row as JSON, so once the column is dropped it reads as null and no Request is a Guest submission.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

-- Released and Closed Requests refuse to be deleted (0029, 0031). They are switched back on, and checked, below.
ALTER TABLE public.requests DISABLE TRIGGER protect_request_release, DISABLE TRIGGER protect_request_closure;

-- 1. Every Guest submission and its Follow-ups, the whole chain, deepest first: a Request goes once nothing follows it
--    up, so the Follow-ups go before what they follow up and each Guest submission goes last of its chain. Comments,
--    reviews, revisions, attachment rows, subscriptions, notifications and Same problem rows go with each by cascade.
DO $$
BEGIN
  LOOP
    WITH RECURSIVE chain AS (
      SELECT r.org_id, r.id FROM public.requests r WHERE (to_jsonb(r) ->> 'guest_submission')::boolean
      UNION
      SELECT f.org_id, f.id FROM chain JOIN public.requests f ON f.org_id = chain.org_id AND f.follow_up_of = chain.id
    )
    DELETE FROM public.requests r USING chain
    WHERE r.org_id = chain.org_id AND r.id = chain.id
      AND NOT EXISTS (SELECT 1 FROM public.requests later WHERE later.org_id = r.org_id AND later.follow_up_of = r.id);
    EXIT WHEN NOT FOUND;
  END LOOP;
END $$;

-- 2. Each Guest's own rows in the workspace they are a Guest of. Their rows in other workspaces, and their profile and
--    account, stay.
DELETE FROM public.saved_views x USING public.member m
WHERE m.role = 'guest' AND x.org_id = m.organization_id AND x.owner_id = m.user_id;
DELETE FROM public.delivery_preferences x USING public.member m
WHERE m.role = 'guest' AND x.org_id = m.organization_id AND x.user_id = m.user_id;
DELETE FROM public.first_run_progress x USING public.member m
WHERE m.role = 'guest' AND x.org_id = m.organization_id AND x.user_id = m.user_id;
DELETE FROM public.request_subscriptions x USING public.member m
WHERE m.role = 'guest' AND x.org_id = m.organization_id AND x.user_id = m.user_id;
DELETE FROM public.notifications x USING public.member m
WHERE m.role = 'guest' AND x.org_id = m.organization_id AND x.user_id = m.user_id;

-- 3. Their memberships, then every Guest invitation, pending, answered or withdrawn: a pending one's link stops working.
DELETE FROM public.member WHERE role = 'guest';
DELETE FROM public.invitation WHERE role = 'guest';

ALTER TABLE public.requests ENABLE TRIGGER protect_request_release, ENABLE TRIGGER protect_request_closure;
DO $$
BEGIN
  IF (SELECT count(*) FROM pg_catalog.pg_trigger
      WHERE tgrelid = 'public.requests'::regclass AND tgenabled = 'O'
        AND tgname IN ('protect_request_release', 'protect_request_closure')) <> 2 THEN
    RAISE EXCEPTION 'The guards on Requests are not both on, so nothing was deleted';
  END IF;
END $$;

COMMIT;
