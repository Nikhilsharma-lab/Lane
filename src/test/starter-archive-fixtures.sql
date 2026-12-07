-- Applied only to loopback lane_test, immediately before migration 0060 (archiving unused starter metrics, #530).
-- Two workspaces with the seven starter metrics as Lane added them, some used by a Request's goal or guardrail, one
-- renamed, one archived by a person. src/db/starter-archive-migration-schema.test.ts checks what the migration does.
CREATE FUNCTION pg_temp.v5(main jsonb, guardrails jsonb) RETURNS jsonb LANGUAGE sql AS $$
 SELECT jsonb_build_object('kind', 'measurement', 'version', 5,
  'primary', jsonb_build_object('key', 'definition', 'unit', 'percent', 'current', 10, 'target', 20, 'noBaseline', false, 'check', '') || main,
  'measurement', '{"audience":"all","platform":"all","windowDays":30,"exactDates":false,"startDate":"","endDate":""}'::jsonb,
  'guardrails', COALESCE((SELECT jsonb_agg(jsonb_build_object('key', 'definition', 'unit', 'percent', 'current', null, 'noBaseline', false, 'operator', 'at_most', 'limit', 5) || g ORDER BY o)
   FROM jsonb_array_elements(guardrails) WITH ORDINALITY AS e(g, o)), '[]'::jsonb))
$$;

INSERT INTO organizations(id,name,slug) VALUES
 ('org_starter_archive','Starter archive','starter-archive'),
 ('org_starter_archive_b','Starter archive B','starter-archive-b');

-- The starters, with ids ending in the workspace (a, b) and a number. Support contact rate was renamed in A, and Action
-- count archived there by a person.
INSERT INTO metric_definitions(id,org_id,name,unit,how_counted,starter_key,created_by) VALUES
 ('5a000000-0000-4000-8000-00000000a001','org_starter_archive','Conversion rate','percent','Share of people who start the step and finish it, within the measurement window.','conversion',NULL),
 ('5a000000-0000-4000-8000-00000000a002','org_starter_archive','Feature adoption rate','percent','Share of active users who use the feature at least once within the measurement window.','adoption',NULL),
 ('5a000000-0000-4000-8000-00000000a003','org_starter_archive','User error rate','percent','Share of people who hit an error while doing the task, within the measurement window.','error',NULL),
 ('5a000000-0000-4000-8000-00000000a004','org_starter_archive','Support tickets','percent','Share of users who contact support about this area, within the measurement window.','support',NULL),
 ('5a000000-0000-4000-8000-00000000a005','org_starter_archive','Customer satisfaction','percent','Share of survey responses that rate their experience as satisfied.','csat',NULL),
 ('5a000000-0000-4000-8000-00000000a006','org_starter_archive','Median time to convert','seconds','Median time from starting the step to finishing it.','duration',NULL),
 ('5a000000-0000-4000-8000-00000000a007','org_starter_archive','Action count','count','Number of times people take the action within the measurement window.','events',NULL),
 ('5a000000-0000-4000-8000-00000000b001','org_starter_archive_b','Conversion rate','percent','Share of people who start the step and finish it, within the measurement window.','conversion',NULL),
 ('5a000000-0000-4000-8000-00000000b002','org_starter_archive_b','Feature adoption rate','percent','Share of active users who use the feature at least once within the measurement window.','adoption',NULL);
-- Definitions a person added: the main metric beside a starter guardrail, and one later merged into a starter.
INSERT INTO metric_definitions(id,org_id,name,unit,created_by) VALUES
 ('5a000000-0000-4000-8000-00000000a101','org_starter_archive','Checkout errors','count','user_test_admin_a'),
 ('5a000000-0000-4000-8000-00000000a102','org_starter_archive','Time to checkout','seconds','user_test_admin_a');

INSERT INTO metric_definition_history(org_id,definition_id,revision,kind,before,after,author_id)
SELECT org_id, id, 1, 'created', NULL, jsonb_build_object('name', name, 'unit', unit, 'link', link, 'howCounted', how_counted,
 'archivedAt', NULL, 'mergedIntoId', NULL), created_by
FROM metric_definitions WHERE org_id IN ('org_starter_archive', 'org_starter_archive_b');
INSERT INTO metric_definition_history(org_id,definition_id,revision,kind,before,after,author_id) VALUES
 ('org_starter_archive','5a000000-0000-4000-8000-00000000a004',2,'edited','{"name":"Support contact rate"}','{"name":"Support tickets"}','user_test_admin_a');

INSERT INTO requests(org_id,title,description,status,created_by,created_at,expected_impact) VALUES
 -- Feature adoption rate is a goal's main metric.
 ('org_starter_archive','Adoption goal','Fixture','open','user_test_admin_a','2026-11-01T00:00:00Z',
  pg_temp.v5('{"definitionId":"5a000000-0000-4000-8000-00000000a002","name":"Feature adoption rate"}', '[]')),
 -- User error rate is only a guardrail.
 ('org_starter_archive','Guardrail only','Fixture','open','user_test_admin_a','2026-11-02T00:00:00Z',
  pg_temp.v5('{"definitionId":"5a000000-0000-4000-8000-00000000a101","name":"Checkout errors","unit":"count"}',
   '[{"definitionId":"5a000000-0000-4000-8000-00000000a003","name":"User error rate"}]')),
 -- Customer satisfaction is named by an older plan's built-in key, in its starter unit.
 ('org_starter_archive','Older plan','Fixture','open','user_test_admin_a','2026-11-03T00:00:00Z',
  '{"kind":"measurement","version":4,"primary":{"key":"csat","unit":"percent","name":"","current":10,"target":20,"noBaseline":false,"check":""},"measurement":{"audience":"all","platform":"all","windowDays":30,"exactDates":false,"startDate":"","endDate":""},"guardrails":[]}'::jsonb),
 -- Time to checkout, later merged into Median time to convert, is a goal's main metric.
 ('org_starter_archive','Merged goal','Fixture','open','user_test_admin_a','2026-11-04T00:00:00Z',
  pg_temp.v5('{"definitionId":"5a000000-0000-4000-8000-00000000a102","name":"Time to checkout","unit":"seconds"}', '[]')),
 -- In workspace B, Conversion rate is a goal's main metric; A's Conversion rate is used nowhere.
 ('org_starter_archive_b','Conversion goal','Fixture','open','user_test_admin_a','2026-11-05T00:00:00Z',
  pg_temp.v5('{"definitionId":"5a000000-0000-4000-8000-00000000b001","name":"Conversion rate"}', '[]'));

UPDATE metric_definitions SET merged_into_id = '5a000000-0000-4000-8000-00000000a006'
 WHERE id = '5a000000-0000-4000-8000-00000000a102';
INSERT INTO metric_definition_history(org_id,definition_id,revision,kind,before,after,author_id) VALUES
 ('org_starter_archive','5a000000-0000-4000-8000-00000000a102',2,'merged_away','{"mergedIntoId":null}','{"mergedIntoId":"5a000000-0000-4000-8000-00000000a006"}','user_test_admin_a');
UPDATE metric_definitions SET archived_at = '2026-11-10T00:00:00Z' WHERE id = '5a000000-0000-4000-8000-00000000a007';
INSERT INTO metric_definition_history(org_id,definition_id,revision,kind,before,after,author_id) VALUES
 ('org_starter_archive','5a000000-0000-4000-8000-00000000a007',2,'archived','{"archivedAt":null}','{"archivedAt":"2026-11-10T00:00:00.000Z"}','user_test_admin_a');
