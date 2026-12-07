-- #531 (spec #523; storage approved on #494, 2026-12-05): each person's Standard metric switches, per workspace.
-- Settings → Metrics has one switch per Standard metric (#510); switching one off hides it from that person's own
-- metric popup in that workspace and changes nothing else. A row means "switched off": no row is on, so all seven
-- start on and a Standard metric added later shows by default. Switching back on deletes the row. A small Lane
-- table keyed by workspace and person, like first_run_progress and delivery_preferences, rather than a column on
-- Better Auth's member table, which Better Auth owns and which holds membership state alone.
-- The keys are STANDARD_METRIC_KEYS in src/lib/standard-metrics.ts; a new Standard metric widens the check.
-- Apply after a verified backup; staging before production.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

CREATE TABLE public.standard_metrics_switched_off (
  org_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  metric_key text NOT NULL CONSTRAINT standard_metrics_switched_off_key_check CHECK (metric_key IN
    ('task_completion', 'time_on_task', 'error_rate', 'conversion', 'feature_adoption', 'csat', 'retention')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, user_id, metric_key)
);
CREATE INDEX standard_metrics_switched_off_user_idx ON public.standard_metrics_switched_off (user_id);

ALTER TABLE public.standard_metrics_switched_off ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.standard_metrics_switched_off FROM PUBLIC;
-- Guarded like 0028: Supabase has these roles, a plain Postgres (CI, fresh local) does not.
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN REVOKE ALL ON public.standard_metrics_switched_off FROM anon; END IF;
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN REVOKE ALL ON public.standard_metrics_switched_off FROM authenticated; END IF;
END $$;

COMMIT;
