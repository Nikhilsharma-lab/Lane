-- #534 (spec #523; the PRD rule decided on #497, this clause approved in writing by Nikhil on #496, 2026-12-05):
--  a Request with a measured goal (a Metric or a Pass/fail check: expected_impact is set) needs a PRD before pickup.
--  request_measurement_ready() gains the PRD as two arguments, the Request's prd_url and prd_attachment_id (0057),
--  and is true for a measured goal only when one of them is set. The rule reads only the goal, never labels.
--  No measurable impact (expected_impact null) needs none. Goals saved before the measurement plan (kind 'metric' or
--  'verification') are a Metric or a Pass/fail check, so they need one too.
--  The old two-argument function is dropped, so nothing can check readiness without the PRD. Its one caller is the
--  pickup update's guard (src/lib/request-transition.ts), which passes the locked row's columns.
--  This changes no rows: existing Open, measured Requests without a PRD can't be picked up until one is added, and
--  Requests already picked up keep going without one.
-- Apply after 0057, after a verified backup; staging before production. Ship with the app change in the same release.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DROP FUNCTION public.request_measurement_ready(jsonb, text);

CREATE FUNCTION public.request_measurement_ready(impact jsonb, request_type text, prd_url text, prd_attachment_id uuid)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE SECURITY INVOKER
SET search_path = pg_catalog AS $$
BEGIN
  IF impact IS NULL THEN RETURN true; END IF;
  -- Goals saved before the measurement plan keep the plan rule they shipped with (none); only the PRD is new for them.
  IF COALESCE(impact->>'kind' NOT IN ('metric','verification'), true) THEN
    IF NOT public.request_measurement_valid(impact, request_type) THEN RETURN false; END IF;
    IF impact->'primary'->>'key' <> 'check'
      AND impact->'primary'->'current' = 'null'::jsonb
      AND impact->'primary'->'noBaseline' <> 'true'::jsonb THEN RETURN false; END IF;
  END IF;
  RETURN prd_url IS NOT NULL OR prd_attachment_id IS NOT NULL;
END;
$$;

COMMIT;
