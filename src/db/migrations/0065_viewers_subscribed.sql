-- #661 (spec #660, "Migration A"): Viewers comment now, so an action subscribes a Viewer the way it subscribes Admins
-- and Members. The rules are 0062's: a person's own action (for a Viewer, only adding a comment) subscribes them even
-- after Unsubscribe; being mentioned subscribes only someone with no row yet. A Guest is still subscribed only on their
-- own submission. Nothing is backfilled: past comments and mentions of Viewers subscribe nobody.
-- Only public.subscribe_to_request changes; request_subscribers already lists Viewers.
-- Apply after a verified backup; staging before production.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE OR REPLACE FUNCTION public.subscribe_to_request(person text, org text, request uuid, reason public.subscription_reason)
RETURNS integer LANGUAGE sql VOLATILE AS $$
  WITH wrote AS (
    INSERT INTO public.request_subscriptions AS s (org_id, request_id, user_id, state)
    SELECT org, request, person, 'subscribed'
    WHERE person IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.member m JOIN public.requests r ON r.org_id = org AND r.id = request
        WHERE m.organization_id = org AND m.user_id = person
          AND (m.role IN ('admin', 'member', 'viewer') OR (m.role = 'guest' AND r.created_by = person)))
    ON CONFLICT (org_id, request_id, user_id) DO UPDATE SET state = 'subscribed', updated_at = now()
      WHERE reason <> 'mentioned' AND s.state <> 'subscribed'
    RETURNING 1
  )
  SELECT count(*)::integer FROM wrote
$$;

REVOKE ALL ON FUNCTION public.subscribe_to_request(text, text, uuid, public.subscription_reason) FROM PUBLIC;

COMMIT;
