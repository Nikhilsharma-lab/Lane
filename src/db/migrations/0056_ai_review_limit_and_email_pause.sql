-- The AI review limit and the Inbox email pause move from Upstash Redis into Lane's own Postgres. Production's free
-- Upstash database was archived for inactivity on 2026-12-04: the limit failed closed, so nobody could review a
-- Request, and the pause answered paused, so all Inbox email was held. Neither table references another, so this
-- applies before or after 0055 and the running build ignores both until a build that reads them is deployed.
-- Apply after a verified backup; staging before production.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- One row per AI review a person was allowed (src/lib/rate-limit.ts): at most 5 in any 60 seconds. Each check
-- deletes every row older than the window, so the table holds only the last minute's reviews. `user_id` is the
-- session's user id with no foreign key, so a missing profile row can never stop a review.
CREATE TABLE public.ai_review_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  attempted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_review_attempts_user_idx ON public.ai_review_attempts (user_id, attempted_at);
CREATE INDEX ai_review_attempts_attempted_at_idx ON public.ai_review_attempts (attempted_at);

-- At most one row (src/lib/email-pause.ts): once Resend refuses a send, Inbox email holds until `paused_until`, the
-- next 00:00 UTC, so it can't use up the sends a code or an invitation needs (#333 Q7).
CREATE TABLE public.inbox_email_pause (
  id boolean PRIMARY KEY DEFAULT true CONSTRAINT inbox_email_pause_one_row CHECK (id),
  paused_until timestamptz NOT NULL
);

-- No Data API access: only Lane's server code reads or writes them.
ALTER TABLE public.ai_review_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inbox_email_pause ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_review_attempts FROM PUBLIC;
REVOKE ALL ON public.inbox_email_pause FROM PUBLIC;
-- Guarded like 0028: Supabase has these roles, a plain Postgres (CI, fresh local) does not.
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
  REVOKE ALL ON public.ai_review_attempts FROM anon;
  REVOKE ALL ON public.inbox_email_pause FROM anon;
 END IF;
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
  REVOKE ALL ON public.ai_review_attempts FROM authenticated;
  REVOKE ALL ON public.inbox_email_pause FROM authenticated;
 END IF;
END $$;

COMMIT;
