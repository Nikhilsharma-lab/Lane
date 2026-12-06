-- #516 (spec #514, plan #349): drops `profiles.avatar_url`, the Clerk-era column nothing has read or written since
-- increment 5 (#335 Q2, moved to increment 7). People show as initials. Nothing else changes.
-- Expand/contract: the build whose schema no longer names the column serves an environment before this runs there.
-- Once it has run, a build that still names the column (`41e2b23b` and earlier) fails on `profiles`.
-- It refuses, changing nothing, while any profile holds a value that isn't null or blank, giving only the count.
-- The cutover kit applies it (`apply <env>`) after a rehearsal of the latest export with this same file.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
DECLARE
  held integer;
BEGIN
  SELECT count(*) INTO held FROM public.profiles WHERE btrim(avatar_url) <> '';
  IF held > 0 THEN
    RAISE EXCEPTION 'profiles.avatar_url holds a value in % row(s), so 0056 dropped nothing.', held;
  END IF;
END $$;

ALTER TABLE public.profiles DROP COLUMN avatar_url;

COMMIT;
