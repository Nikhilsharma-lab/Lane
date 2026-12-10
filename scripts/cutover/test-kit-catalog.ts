// The cutover kit's test setup (#411), its reads of a scratch database: digests of every table's rows, its schema,
// keys and triggers, to show what a run changed and what it left as it was. Moved from test-kit.ts (#540).
import type { Scratch } from "./test-kit";

/** Whether the local server has a database of that name. */
export async function databaseExists(sql: Scratch["sql"], database: string): Promise<boolean> {
  const rows = await sql`select 1 from pg_database where datname = ${database}`;
  return rows.length > 0;
}

/** Every public table's row count and a digest of its rows, to show a run changed nothing in the database. */
export async function tableDigests(sql: Scratch["sql"]): Promise<Record<string, string>> {
  const rows = await sql<{ name: string; digest: string }[]>`
    select c.relname as name,
      (xpath('/row/d/text()', query_to_xml(format(
        'select count(*) || '':'' || coalesce(md5(string_agg(to_jsonb(t)::text, '','' order by to_jsonb(t)::text)), '''') as d from public.%I t',
        c.relname), false, true, '')))[1]::text as digest
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') order by 1`;
  return Object.fromEntries(rows.map((row) => [row.name, row.digest]));
}

/** Each table's row count, as `tableDigests` gave it: to show a run kept every row, whatever it did to the schema. */
export function rowCounts(digests: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(digests).map(([table, digest]) => [table, digest.split(":")[0]]));
}

/**
 * Every public column and index, and with `constraints` every constraint, sorted: what a migration adds or drops, so
 * a run that changed nothing leaves this as it was.
 */
export async function schema(sql: Scratch["sql"], { constraints = false } = {}): Promise<string[]> {
  const parts = [
    "select 'column ' || table_name || '.' || column_name as item from information_schema.columns where table_schema = 'public'",
    "select 'index ' || indexname from pg_indexes where schemaname = 'public'",
    ...(constraints
      ? ["select 'constraint ' || conname from pg_constraint where connamespace = 'public'::regnamespace"]
      : []),
  ];
  const rows = await sql.unsafe<{ item: string }[]>(`${parts.join(" union all ")} order by 1`);
  return rows.map((row) => row.item);
}

/**
 * The public tables' foreign keys and triggers, as the catalog has them: each foreign key's table, name and
 * definition; each trigger's table, name, enabled state and definition; and how many internal (foreign-key)
 * triggers each table has, whose names carry OIDs. To show a run left every one as it was.
 */
export async function keysAndTriggers(sql: Scratch["sql"]): Promise<string[]> {
  const rows = await sql<{ line: string }[]>`
    with tables as (
      select c.oid from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'p'))
    select format('foreign key %s %s %s valid=%s', conrelid::regclass, conname, pg_get_constraintdef(oid), convalidated) as line
      from pg_constraint where contype = 'f' and conrelid in (select oid from tables)
    union all
    select format('trigger %s %s %s %s', tgrelid::regclass, tgname, tgenabled, pg_get_triggerdef(oid))
      from pg_trigger where not tgisinternal and tgrelid in (select oid from tables)
    union all
    select format('internal triggers %s %s', tgrelid::regclass, count(*))
      from pg_trigger where tgisinternal and tgrelid in (select oid from tables) group by tgrelid
    order by 1`;
  return rows.map((row) => row.line);
}
