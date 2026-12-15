-- #624 (spec #620, decided in #614, #615 and #616): Settings → Notifications. Each person's row per workspace keeps
-- its Where (`channel`: email, slack or off) and gains:
--   return_channel          the channel Allow notifications returns to when switched back on (never off);
--   all_activity            All activity on or off; empty means the role's default (off, on for Guests), so no
--                           role is copied here;
--   notifications_on_since  when Where last went from Off to on; empty means since the person joined;
--   all_activity_on_since   when All activity last went from off to on; empty means since the person joined.
-- Carry-over: every saved row keeps its Where; an Off row returns to Email, the others to their own channel.
-- "Off sends nothing except Result due" (0041) is reversed: Off sends nothing about Requests.
-- Apply after a verified backup; staging before production.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

ALTER TABLE public.delivery_preferences
  ADD COLUMN return_channel text NOT NULL DEFAULT 'email'
    CONSTRAINT delivery_preferences_return_channel_check CHECK (return_channel IN ('email', 'slack')),
  ADD COLUMN all_activity boolean,
  ADD COLUMN notifications_on_since timestamptz,
  ADD COLUMN all_activity_on_since timestamptz;

UPDATE public.delivery_preferences SET return_channel = channel WHERE channel = 'slack';

COMMIT;
