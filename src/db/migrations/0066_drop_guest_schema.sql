-- #668 (spec #660, "Migration B"): the Guest-only schema goes. Lane has three roles, Admin, Member and Viewer, and
-- nobody files for free, so Guest submissions, taking them on and "Waiting to be taken on" left the app (#664).
-- Run the Guest delete script (scripts/guests/delete-guests.mts) first: this migration refuses while any Guest
-- submission, Guest membership or Guest invitation is left, so a Guest invited since the script ran stops it. Run the
-- script again, then this.
--  - Drops requests.guest_submission, taken_on_by and taken_on_at, their two checks and the waiting index, the trigger
--    that kept them from changing, and the Free Request count on taking on.
--  - Every new Request still counts one Free Request: the count on filing loses its WHEN, since no Request waits
--    uncounted any more.
--  - Filing subscribes the filer for 'filed' only. subscribe_to_request and request_subscribers lose their Guest
--    branch (Viewers stay subscribed as 0065 set), and subscription_reason loses 'guest_submitted'. No column stores
--    a reason, so the type and subscribe_to_request are made again together.
--  - taken_on and guest_submitted stay in notification_type, since Postgres can't drop enum values in place; a check
--    refuses them, as 0040 did for the reminders. Rows of those kinds went with the Guest submissions they named.
-- Once it has run, a build from before #664 can't run on it: roll the deployment back only to #664's build or later.
-- Apply after a verified backup; staging before production.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- Nothing can file, join or be invited as a Guest between the count and the drop.
LOCK TABLE public.requests IN ACCESS EXCLUSIVE MODE;
LOCK TABLE public.member, public.invitation IN SHARE MODE;

DO $$
DECLARE submissions integer; members integer; invitations integer;
BEGIN
  SELECT count(*) INTO submissions FROM public.requests WHERE guest_submission;
  SELECT count(*) INTO members FROM public.member WHERE role = 'guest';
  SELECT count(*) INTO invitations FROM public.invitation WHERE role = 'guest';
  IF submissions + members + invitations > 0 THEN
    RAISE EXCEPTION '0066 refuses while Guest rows are left: % Guest submission(s), % Guest member(s), % Guest invitation(s). Run the Guest delete script with --delete, then apply 0066 again. Nothing was changed.',
      submissions, members, invitations;
  END IF;
END $$;

DROP TRIGGER protect_guest_submission ON public.requests;
DROP FUNCTION public.protect_guest_submission();
DROP TRIGGER count_free_request_taken_on ON public.requests;
DROP TRIGGER count_free_request_created ON public.requests;
CREATE TRIGGER count_free_request_created AFTER INSERT ON public.requests
 FOR EACH ROW EXECUTE FUNCTION public.count_free_request();

DROP INDEX public.requests_guest_waiting_idx;
ALTER TABLE public.requests
 DROP CONSTRAINT requests_taken_on_check,
 DROP CONSTRAINT requests_guest_submission_waiting_check,
 DROP COLUMN guest_submission,
 DROP COLUMN taken_on_by,
 DROP COLUMN taken_on_at;

CREATE OR REPLACE FUNCTION public.subscribe_filer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM public.subscribe_to_request(NEW.created_by, NEW.org_id, NEW.id, 'filed'::public.subscription_reason);
 RETURN NULL;
END $$;

DROP FUNCTION public.subscribe_to_request(text, text, uuid, public.subscription_reason);
DROP TYPE public.subscription_reason;
CREATE TYPE public.subscription_reason AS ENUM (
  'filed', 'picked_up', 'asked_to_review', 'commented', 'mentioned', 'became_requester'
);
CREATE FUNCTION public.subscribe_to_request(person text, org text, request uuid, reason public.subscription_reason)
RETURNS integer LANGUAGE sql VOLATILE AS $$
  WITH wrote AS (
    INSERT INTO public.request_subscriptions AS s (org_id, request_id, user_id, state)
    SELECT org, request, person, 'subscribed'
    WHERE person IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.member m JOIN public.requests r ON r.org_id = org AND r.id = request
        WHERE m.organization_id = org AND m.user_id = person AND m.role IN ('admin', 'member', 'viewer'))
    ON CONFLICT (org_id, request_id, user_id) DO UPDATE SET state = 'subscribed', updated_at = now()
      WHERE reason <> 'mentioned' AND s.state <> 'subscribed'
    RETURNING 1
  )
  SELECT count(*)::integer FROM wrote
$$;
REVOKE ALL ON FUNCTION public.subscribe_to_request(text, text, uuid, public.subscription_reason) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.request_subscribers(org text, request uuid)
RETURNS text[] LANGUAGE sql STABLE AS $$
  SELECT coalesce(array_agg(s.user_id ORDER BY s.user_id), '{}')
  FROM public.request_subscriptions s
  JOIN public.member m ON m.organization_id = s.org_id AND m.user_id = s.user_id
  WHERE s.org_id = org AND s.request_id = request AND s.state = 'subscribed'
    AND m.role IN ('admin', 'member', 'viewer')
$$;

ALTER TABLE public.notifications
 ADD CONSTRAINT notifications_retired_guest_kind_check CHECK (type NOT IN ('taken_on', 'guest_submitted'));

COMMIT;
