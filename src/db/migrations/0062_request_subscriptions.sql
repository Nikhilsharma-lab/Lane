-- #621 (spec #620, approved in #611): each Request's subscriber list. One row per person per Request per workspace,
-- subscribed or unsubscribed. An unsubscribed row is kept, so other people's activity can't subscribe someone again.
-- src/lib/request-subscriptions.ts owns the rules and calls the two functions below:
--  - public.subscribe_to_request: subscribes a person because of an action, in that action's own statement or
--    transaction. Their own action (filing, a Guest submission, pick up, being asked to review, commenting, becoming
--    the Requester) subscribes them even after Unsubscribe; being mentioned subscribes only someone with no row yet.
--    Viewers are never subscribed this way, and a Guest only on their own submission. Filing is the trigger
--    subscribe_filer, so every way a Request is filed subscribes its filer in the same statement.
--  - public.request_subscribers: the subscribers who can see the Request now (Admins, Members and Viewers; a Guest only
--    on their own submission), so a row left behind by a role change or a departure never reaches anyone.
-- It backfills existing Requests once, through the same rule: the Requester after any handover, the Guest submitter,
-- whoever picked it up, the member Reviewers and every past commenter.
-- Apply after a verified backup; staging before production.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

CREATE TABLE public.request_subscriptions (
  org_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  request_id uuid NOT NULL,
  user_id text NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  state text NOT NULL CONSTRAINT request_subscriptions_state_check CHECK (state IN ('subscribed', 'unsubscribed')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, request_id, user_id),
  FOREIGN KEY (org_id, request_id) REFERENCES public.requests(org_id, id) ON DELETE CASCADE
);
CREATE INDEX request_subscriptions_user_idx ON public.request_subscriptions (user_id);

CREATE TYPE public.subscription_reason AS ENUM (
  'filed', 'guest_submitted', 'picked_up', 'asked_to_review', 'commented', 'mentioned', 'became_requester'
);

CREATE FUNCTION public.subscribe_to_request(person text, org text, request uuid, reason public.subscription_reason)
RETURNS integer LANGUAGE sql VOLATILE AS $$
  WITH wrote AS (
    INSERT INTO public.request_subscriptions AS s (org_id, request_id, user_id, state)
    SELECT org, request, person, 'subscribed'
    WHERE person IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.member m JOIN public.requests r ON r.org_id = org AND r.id = request
        WHERE m.organization_id = org AND m.user_id = person
          AND (m.role IN ('admin', 'member') OR (m.role = 'guest' AND r.created_by = person)))
    ON CONFLICT (org_id, request_id, user_id) DO UPDATE SET state = 'subscribed', updated_at = now()
      WHERE reason <> 'mentioned' AND s.state <> 'subscribed'
    RETURNING 1
  )
  SELECT count(*)::integer FROM wrote
$$;

CREATE FUNCTION public.request_subscribers(org text, request uuid)
RETURNS text[] LANGUAGE sql STABLE AS $$
  SELECT coalesce(array_agg(s.user_id ORDER BY s.user_id), '{}')
  FROM public.request_subscriptions s
  JOIN public.requests r ON r.org_id = s.org_id AND r.id = s.request_id
  JOIN public.member m ON m.organization_id = s.org_id AND m.user_id = s.user_id
  WHERE s.org_id = org AND s.request_id = request AND s.state = 'subscribed'
    AND (m.role IN ('admin', 'member', 'viewer') OR (m.role = 'guest' AND r.created_by = s.user_id))
$$;

-- Filing a Request subscribes whoever filed it, in the filing's own statement, however it is filed (Intake, a
-- Follow-up, a Guest submission).
CREATE FUNCTION public.subscribe_filer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM public.subscribe_to_request(NEW.created_by, NEW.org_id, NEW.id,
  CASE WHEN NEW.guest_submission THEN 'guest_submitted' ELSE 'filed' END::public.subscription_reason);
 RETURN NULL;
END $$;
CREATE TRIGGER subscribe_filer AFTER INSERT ON public.requests
 FOR EACH ROW EXECUTE FUNCTION public.subscribe_filer();

REVOKE ALL ON FUNCTION public.subscribe_to_request(text, text, uuid, public.subscription_reason) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.request_subscribers(text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.subscribe_filer() FROM PUBLIC;

-- The one-time backfill.
WITH people(person, org, request, reason) AS (
  SELECT coalesce(r.release_state->>'ownerId', r.taken_on_by, r.created_by), r.org_id, r.id, 'became_requester'
  FROM public.requests r
  UNION ALL
  SELECT r.created_by, r.org_id, r.id, 'guest_submitted' FROM public.requests r WHERE r.guest_submission
  UNION ALL
  SELECT r.assigned_to, r.org_id, r.id, 'picked_up' FROM public.requests r WHERE r.assigned_to IS NOT NULL
  UNION ALL
  SELECT x->'nominee'->>'userId', a.org_id, a.request_id, 'asked_to_review'
  FROM public.request_agreements a, jsonb_array_elements(a.reviewers) x
  WHERE x->'nominee'->>'kind' = 'member'
  UNION ALL
  SELECT DISTINCT c.author_id, r.org_id, r.id, 'commented'
  FROM public.comments c JOIN public.requests r ON r.id = c.request_id
)
SELECT count(public.subscribe_to_request(person, org, request, reason::public.subscription_reason)) FROM people;

-- No Data API access: Lane's server code owns access.
ALTER TABLE public.request_subscriptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.request_subscriptions FROM PUBLIC;
-- Guarded like 0028: Supabase has these roles, a plain Postgres (CI, fresh local) does not.
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN REVOKE ALL ON public.request_subscriptions FROM anon; END IF;
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN REVOKE ALL ON public.request_subscriptions FROM authenticated; END IF;
END $$;

COMMIT;
