-- #622 (spec #620, decided in #612): the Inbox's new For-your-information kinds. Release recorded, Closed (its detail
-- says whether it closed without a result), a handover to you, a Guest submission taken on, and a Guest submission
-- waiting for an Admin. `mentioned` is written only once mentions ship (#623); every enum change goes in this one
-- migration. Existing rows are untouched.
-- The values are added inside the transaction, as 0018 did; nothing here uses them before COMMIT.
-- Apply after a verified backup; staging before production.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'mentioned';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'release_recorded';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'request_closed';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'handed_over';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'taken_on';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'guest_submitted';

COMMIT;
