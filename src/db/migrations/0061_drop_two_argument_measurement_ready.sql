-- #544 part 4 (spec #523; DEFERRED.md "#523 DEPLOYED TO PRODUCTION", Nikhil 2026-12-07): readiness is only ever
--  checked with the PRD. This drops the two-argument request_measurement_ready(impact jsonb, request_type text) (0022,
--  replaced in 0026) and nothing else. 0058 kept it beside the four-argument one so 0058 could be applied before the
--  new app was deployed: the app deployed before #523 calls it on every pickup. The trigger has fired: #523's build
--  (877a8c17) has served production since 2026-12-10T08:42:25Z, and it calls only the four-argument function
--  (src/lib/request-transition.ts). No function, check, trigger, view or policy calls the two-argument one, so it
--  drops without CASCADE; if something did, the drop would fail and change nothing.
--  This gives up rolling production's deployment back to any build before #523: those builds call the two-argument
--  function on every pickup, so on this schema their pickup fails. From here, fix forward. It changes no rows.
-- Apply after a verified export, through the release kit (rehearse, then apply); Lane Staging before production.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DROP FUNCTION public.request_measurement_ready(jsonb, text);

COMMIT;
