-- #530 (spec #523; decided in #494: Standard metrics, no starters): the starter metrics no one uses leave the library.
--  New workspaces no longer get the seven starter metrics (src/lib/metrics-library.ts stopped adding them). This runs
--  once, in every existing workspace, and archives each active starter metric (starter_key set, not archived, not
--  merged away) when both hold:
--  - no Request's goal or guardrail uses it, counted as the definition-uses read model counts uses
--    (src/lib/data/impact.ts loadDefinitionUses): each Request's goal (a closed result's frozen expectation, else the
--    current one), its main metric and guardrails, resolved as resolveSavedMetrics resolves them (a v5 reference by
--    id; an older built-in key or typed name through 0038's aliases; a built-in key in its starter unit to the
--    starter). A definition merged into the starter counts as the starter.
--  - its name is still the starter's original name.
--  Each archive gets a history entry with no author: Lane archived it ("Archived by Lane" on the metric's page).
--  History's author check (0037) allowed no author only on a creation; it is widened to this archive too.
--  starter_key stays, so the rows remain identifiable. Starters in use, or renamed, are left as they are, and a
--  person can archive, restore or merge any of them as before.
-- Apply after a verified backup; staging before production.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

ALTER TABLE public.metric_definition_history DROP CONSTRAINT metric_definition_history_author_check;
-- Only Lane's own changes have no author: a creation (the starter metrics, 0038's move into the library) or the
-- archive of an unused starter metric (this migration).
ALTER TABLE public.metric_definition_history ADD CONSTRAINT metric_definition_history_author_check
 CHECK (author_id IS NOT NULL OR kind IN ('created', 'archived'));

-- The starter metrics as Lane added them (0038; src/lib/metrics-library.ts before #530).
CREATE TEMP TABLE starter_metrics (key text PRIMARY KEY, name text NOT NULL, unit text NOT NULL) ON COMMIT DROP;
INSERT INTO starter_metrics VALUES
 ('conversion', 'Conversion rate', 'percent'),
 ('adoption', 'Feature adoption rate', 'percent'),
 ('error', 'User error rate', 'percent'),
 ('support', 'Support contact rate', 'percent'),
 ('csat', 'Customer satisfaction', 'percent'),
 ('duration', 'Median time to convert', 'seconds'),
 ('events', 'Action count', 'count');

-- The definition each metric on a Request's goal resolves to, before following merges (src/lib/saved-metrics.ts
-- reads the same metrics; pass/fail checks and metrics without a unit name nothing).
CREATE TEMP TABLE goal_metrics ON COMMIT DROP AS
WITH goals AS (
 SELECT r.org_id, COALESCE(NULLIF(r.outcome_closure -> 'expected', 'null'::jsonb), r.expected_impact) AS impact
 FROM public.requests r
), metrics AS (
 SELECT g.org_id, e.m ->> 'key' AS key, e.m ->> 'name' AS name, e.m ->> 'unit' AS unit, e.m ->> 'definitionId' AS definition_id
 FROM goals g CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(g.impact) = 'object' AND g.impact ->> 'kind' = 'measurement'
  THEN jsonb_build_array(g.impact -> 'primary')
   || CASE WHEN jsonb_typeof(g.impact -> 'guardrails') = 'array' THEN g.impact -> 'guardrails' ELSE '[]'::jsonb END
  ELSE '[]'::jsonb END) AS e(m)
 WHERE jsonb_typeof(e.m) = 'object'
 UNION ALL
 -- The older Metric and Verified result goals saved typed names.
 SELECT g.org_id, 'custom', e.m ->> 'metric', e.m ->> 'unit', NULL
 FROM goals g CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(g.impact) = 'object' AND g.impact ->> 'kind' IN ('metric', 'verification')
  THEN CASE WHEN g.impact ->> 'kind' = 'metric' THEN jsonb_build_array(g.impact) ELSE '[]'::jsonb END
   || CASE WHEN jsonb_typeof(g.impact -> 'guardrail') = 'object' THEN jsonb_build_array(g.impact -> 'guardrail') ELSE '[]'::jsonb END
   || CASE WHEN jsonb_typeof(g.impact -> 'additionalGuardrails') = 'array' THEN g.impact -> 'additionalGuardrails' ELSE '[]'::jsonb END
  ELSE '[]'::jsonb END) AS e(m)
 WHERE jsonb_typeof(e.m) = 'object'
)
SELECT m.org_id, CASE WHEN m.key = 'definition' THEN m.definition_id ELSE COALESCE(
  (SELECT a.definition_id::text FROM public.metric_definition_aliases a
   WHERE a.org_id = m.org_id AND a.unit = public.metric_alias_unit(m.unit)
    AND (a.builtin_key = m.key OR (m.key = 'custom' AND a.typed_name = public.metric_alias_name(m.name)))
   LIMIT 1),
  (SELECT d.id::text FROM public.metric_definitions d JOIN starter_metrics s ON s.key = d.starter_key
   WHERE d.org_id = m.org_id AND s.key = m.key AND s.unit = m.unit)
 ) END AS definition_id
FROM metrics m
WHERE COALESCE(btrim(m.unit), '') <> '';

CREATE TEMP TABLE unused_starters ON COMMIT DROP AS
WITH RECURSIVE candidates AS (
 SELECT d.org_id, d.id FROM public.metric_definitions d JOIN starter_metrics s ON s.key = d.starter_key AND s.name = d.name
 WHERE d.archived_at IS NULL AND d.merged_into_id IS NULL
), family(starter_id, org_id, id) AS (
 SELECT id, org_id, id FROM candidates
 UNION
 SELECT f.starter_id, f.org_id, d.id FROM public.metric_definitions d JOIN family f ON d.org_id = f.org_id AND d.merged_into_id = f.id
)
SELECT c.org_id, c.id FROM candidates c
WHERE NOT EXISTS (
 SELECT 1 FROM family f JOIN goal_metrics g ON g.org_id = f.org_id AND g.definition_id = f.id::text WHERE f.starter_id = c.id
);

-- The archive and its history entry, as archiveMetricDefinition() records one, with no author.
WITH archived AS (
 UPDATE public.metric_definitions d SET archived_at = now()
 FROM unused_starters u WHERE d.org_id = u.org_id AND d.id = u.id
 RETURNING d.org_id, d.id, d.name, d.unit, d.link, d.how_counted, d.archived_at, d.merged_into_id
)
INSERT INTO public.metric_definition_history (org_id, definition_id, revision, kind, before, after, author_id)
SELECT a.org_id, a.id,
 (SELECT COALESCE(max(h.revision), 0) + 1 FROM public.metric_definition_history h WHERE h.org_id = a.org_id AND h.definition_id = a.id),
 'archived', snapshot || jsonb_build_object('archivedAt', NULL),
 snapshot || jsonb_build_object('archivedAt', to_char(a.archived_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')), NULL
FROM archived a
CROSS JOIN LATERAL (SELECT jsonb_build_object('name', a.name, 'unit', a.unit, 'link', a.link, 'howCounted', a.how_counted,
 'mergedIntoId', a.merged_into_id) AS snapshot) AS s;

COMMIT;
