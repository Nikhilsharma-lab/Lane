// #544: 0057–0061 through the kit, run as the runbook runs it (state, export, rehearse, then apply once per
// migration), against a scratch database at 0056 that holds the starter metrics 0060 decides on. Each run applies one
// migration, after its pre-check, or nothing changes at all: 0057–0059 change no rows, 0060 archives exactly the
// starter metrics it said it would, in each workspace, and 0061 (part 4) drops the two-argument readiness function.
// apply-0057-0061-stops.test.ts follows the runs that can't.
import { readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { localServerUrl, MADE_UP_PASSWORD, makeScratch, type Scratch } from "./test-kit";
import { schema, tableDigests } from "./test-kit-catalog";
import { MADE_UP_PASSPHRASE, makeGnupg, sha256, type Gnupg } from "./test-kit-exports";
import { makeWorkingFolder, runKit, stepLog, type KitRun } from "./test-kit-run";
import { missingAfter, missingOf } from "./test-kit-migrations";

const MIGRATIONS = path.resolve(__dirname, "../../src/db/migrations");
const SHA = {
  "0057": sha256(readFileSync(path.join(MIGRATIONS, "0057_request_prd.sql"))),
  "0058": sha256(readFileSync(path.join(MIGRATIONS, "0058_request_prd_pickup.sql"))),
  "0059": sha256(readFileSync(path.join(MIGRATIONS, "0059_standard_metric_switches.sql"))),
  "0060": sha256(readFileSync(path.join(MIGRATIONS, "0060_archive_unused_starter_metrics.sql"))),
  "0061": sha256(readFileSync(path.join(MIGRATIONS, "0061_drop_two_argument_measurement_ready.sql"))),
};
/** Two workspaces' starter metrics, some used, one renamed, one archived by a person (#530's own fixture). */
const STARTER_FIXTURES = path.resolve(__dirname, "../../src/test/starter-archive-fixtures.sql");

let gnupg: Gnupg;
let dir: string;

beforeAll(() => {
  gnupg = makeGnupg();
});
afterAll(() => gnupg?.close());
beforeEach(() => {
  dir = makeWorkingFolder();
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const kit = (scratch: Scratch) => ({
  state: () => runKit(["state", "rehearsal", "--folder", scratch.folder], { dir, clipboard: [scratch.url] }),
  export: () =>
    runKit(["export", "rehearsal", "--folder", scratch.folder], { dir, clipboard: [scratch.url], env: gnupg.env }),
  rehearse: () => runKit(["rehearse", "rehearsal"], { dir, clipboard: [localServerUrl()], env: gnupg.env }),
  apply: () => runKit(["apply", "rehearsal"], { dir, clipboard: [scratch.url] }),
});

async function exportAndRehearse(scratch: Scratch): Promise<string> {
  expect((await kit(scratch).export()).code).toBe(0);
  expect((await kit(scratch).rehearse()).code).toBe(0);
  return String(stepLog(dir, "rehearsal").at(-1)?.export);
}

/** The lines a run printed after the kit's own first line (`Last logged step: …`). */
const printed = (run: KitRun): string[] => run.stdout.trim().split("\n").slice(1);

function expectNoSecret(...runs: KitRun[]): void {
  const log = readFileSync(path.join(dir, "rehearsal", "steps.log"), "utf8");
  for (const output of [...runs.flatMap((run) => [run.stdout, run.stderr]), log]) {
    expect(output).not.toContain(MADE_UP_PASSWORD);
    expect(output).not.toContain(MADE_UP_PASSPHRASE);
  }
}

/**
 * Every public table's rows as `tableDigests` gives them, but each Request read without the two columns 0057 adds:
 * to show the rows are as they were, while those columns hold nothing.
 */
async function rowsBesidePrd(sql: Scratch["sql"]): Promise<Record<string, string>> {
  const [row] = await sql<{ digest: string }[]>`
    select count(*) || ':' || coalesce(md5(string_agg(r.row::text, ',' order by r.row::text)), '') as digest
    from (select to_jsonb(r) - 'prd_url' - 'prd_attachment_id' as row from public.requests r) r`;
  return { ...(await tableDigests(sql)), requests: row.digest };
}

/** The arguments of each public request_measurement_ready(), fewest first. */
async function readinessFunctions(sql: Scratch["sql"]): Promise<number[]> {
  const rows = await sql<{ pronargs: number }[]>`
    select p.pronargs from pg_proc p join pg_namespace s on s.oid = p.pronamespace
    where s.nspname = 'public' and p.proname = 'request_measurement_ready' order by p.pronargs`;
  return rows.map((row) => row.pronargs);
}

/** Starter metrics Lane archived (an authorless archive entry), by workspace. */
async function archivedByLane(sql: Scratch["sql"]): Promise<Record<string, number>> {
  const rows = await sql<{ org_id: string; starters: number }[]>`
    select org_id, count(*)::int as starters from public.metric_definition_history
    where kind = 'archived' and author_id is null group by org_id order by org_id`;
  return Object.fromEntries(rows.map((row) => [row.org_id, row.starters]));
}

describe("0057–0061 on a database at 0056 whose export was rehearsed", () => {
  let scratch: Scratch;
  beforeAll(async () => {
    scratch = await makeScratch({ stopBefore: "0057" });
    await scratch.sql.unsafe(readFileSync(STARTER_FIXTURES, "utf8"));
    await scratch.sql`
      insert into public.request_attachments (id, org_id, request_id, uploaded_by, storage_path, file_name, mime_type, size_bytes, uploaded_at)
      select gen_random_uuid(), org_id, id, 'user_test_admin_a', org_id || '/' || id || '/brief.pdf', 'brief.pdf',
        'application/pdf', 1024, now()
      from public.requests where org_id = 'org_starter_archive' and title in ('Adoption goal', 'Older plan')`;
  }, 60_000);
  afterAll(async () => scratch?.drop());

  it("state reports 0057–0061 missing; rehearse brings the copy to 0061 and logs each file's SHA256", async () => {
    const state = await kit(scratch).state();
    expect(state.stdout).toMatch(/^Latest migration: 0056$/m);
    expect(missingOf(state.stdout)).toBe(missingAfter("0056"));
    // SIGNS also knows the migrations after 0061, which the kit lists after these five.
    expect(missingAfter("0056")).toMatch(/^0057, 0058, 0059, 0060, 0061\b/);

    expect((await kit(scratch).export()).code).toBe(0);
    const run = await kit(scratch).rehearse();

    expect(run.code).toBe(0);
    expect(run.stdout).toMatch(
      /The export already has 0056\.\nApply 0056 to the copy: ok\nApply 0057 to the copy: ok\nApply 0058 to the copy: ok\nApply 0059 to the copy: ok\nApply 0060 to the copy: ok\nApply 0061 to the copy: ok\n/,
    );
    expect(run.stdout).toMatch(/Rehearse: ok\. [^\n]*the copy reached 0061\./);
    expect(stepLog(dir, "rehearsal").at(-1)).toMatchObject({
      step: "rehearse",
      result: "ok",
      counts: { copyMigration: "0061", appliedToCopy: ["0057", "0058", "0059", "0060", "0061"] },
      sha256: SHA,
    });
    expectNoSecret(state, run);
  }, 120_000);

  it("apply brings it to 0057, 0058, 0059, 0060 and 0061, one per run, each after its pre-check; a sixth run changes nothing", async () => {
    const name = await exportAndRehearse(scratch);
    const rows = await rowsBesidePrd(scratch.sql);
    const latest = async () => /^Latest migration: (\d{4})$/m.exec((await kit(scratch).state()).stdout)?.[1];

    const run0057 = await kit(scratch).apply();

    expect(run0057.code).toBe(0);
    expect(printed(run0057)).toEqual([
      "0057 changes no rows. Its unique (id, request_id) builds an index over request_attachments' 2 row(s).",
      `Applying 0057 to rehearsal (rehearsed on ${name}).`,
      "Apply: ok. rehearsal is at 0057. Next: apply rehearsal.",
    ]);
    expect(await rowsBesidePrd(scratch.sql)).toEqual(rows);
    const [prds] = await scratch.sql`
      select count(*)::int as set from public.requests where prd_url is not null or prd_attachment_id is not null`;
    expect(prds.set).toBe(0);
    expect(await schema(scratch.sql, { constraints: true })).toEqual(
      expect.arrayContaining([
        "column requests.prd_url",
        "column requests.prd_attachment_id",
        "constraint request_attachments_id_request_unique",
      ]),
    );
    expect(stepLog(dir, "rehearsal").at(-1)).toMatchObject({
      step: "apply",
      result: "ok",
      export: name,
      counts: { migration: "0057", requestAttachments: 2 },
      sha256: { "0057": SHA["0057"] },
    });
    expect(await latest()).toBe("0057");

    const run0058 = await kit(scratch).apply();

    expect(run0058.code).toBe(0);
    expect(printed(run0058)).toEqual([
      `Applying 0058 to rehearsal (rehearsed on ${name}).`,
      "Apply: ok. rehearsal is at 0058. Next: apply rehearsal.",
    ]);
    expect(await rowsBesidePrd(scratch.sql)).toEqual(rows);
    // The four-argument function arrives beside the two-argument one the build before #523 calls.
    expect(await readinessFunctions(scratch.sql)).toEqual([2, 4]);
    expect(stepLog(dir, "rehearsal").at(-1)).toMatchObject({
      step: "apply",
      result: "ok",
      counts: { migration: "0058" },
      sha256: { "0058": SHA["0058"] },
    });
    expect(await latest()).toBe("0058");

    const run0059 = await kit(scratch).apply();

    expect(run0059.code).toBe(0);
    expect(printed(run0059)).toEqual([
      `Applying 0059 to rehearsal (rehearsed on ${name}).`,
      "Apply: ok. rehearsal is at 0059. Next: apply rehearsal.",
    ]);
    expect(await rowsBesidePrd(scratch.sql)).toEqual({ ...rows, standard_metrics_switched_off: "0:" });
    expect(stepLog(dir, "rehearsal").at(-1)).toMatchObject({
      step: "apply",
      result: "ok",
      counts: { migration: "0059" },
      sha256: { "0059": SHA["0059"] },
    });
    expect(await latest()).toBe("0059");

    expect(await archivedByLane(scratch.sql)).toEqual({});
    const run0060 = await kit(scratch).apply();

    expect(run0060.code).toBe(0);
    // What it said it would archive, in each workspace, is what it archived.
    const archived = await archivedByLane(scratch.sql);
    expect(archived).toMatchObject({ org_starter_archive: 1, org_starter_archive_b: 1 });
    const total = Object.values(archived).reduce((sum, starters) => sum + starters, 0);
    expect(printed(run0060)).toEqual([
      `0060 would archive ${total} starter metric(s) that no Request uses and no one renamed, in ${Object.keys(archived).length} workspace(s).`,
      ...Object.entries(archived).map(([orgId, starters]) => `  ${orgId}: ${starters}`),
      `Applying 0060 to rehearsal (rehearsed on ${name}).`,
      "Apply: ok. rehearsal is at 0060. Next: apply rehearsal.",
    ]);
    const { metric_definitions, metric_definition_history, ...others } = await rowsBesidePrd(scratch.sql);
    const { metric_definitions: _, metric_definition_history: __, ...othersBefore } = rows;
    expect(others).toEqual({ ...othersBefore, standard_metrics_switched_off: "0:" });
    expect(metric_definitions.split(":")[0]).toBe(rows.metric_definitions.split(":")[0]);
    expect(Number(metric_definition_history.split(":")[0])).toBe(
      Number(rows.metric_definition_history.split(":")[0]) + total,
    );
    expect(stepLog(dir, "rehearsal").at(-1)).toMatchObject({
      step: "apply",
      result: "ok",
      counts: { migration: "0060", startersToArchive: total, startersToArchiveByWorkspace: archived },
      sha256: { "0060": SHA["0060"] },
    });
    expect(await latest()).toBe("0060");
    const at0060 = await rowsBesidePrd(scratch.sql);

    const run0061 = await kit(scratch).apply();

    expect(run0061.code).toBe(0);
    expect(printed(run0061)).toEqual([
      "0061 changes no rows. Once it has run, a build before #523 can't pick up a Request: roll the deployment back only to #523's build or later.",
      `Applying 0061 to rehearsal (rehearsed on ${name}).`,
      "Apply: ok. rehearsal is at 0061. Next: state rehearsal.",
    ]);
    expect(await rowsBesidePrd(scratch.sql)).toEqual(at0060);
    // Only the four-argument function is left: readiness is only ever checked with the PRD.
    expect(await readinessFunctions(scratch.sql)).toEqual([4]);
    expect(stepLog(dir, "rehearsal").at(-1)).toMatchObject({
      step: "apply",
      result: "ok",
      export: name,
      counts: { migration: "0061" },
      sha256: { "0061": SHA["0061"] },
    });
    const state = await kit(scratch).state();
    expect(state.stdout).toMatch(/^Latest migration: 0061$/m);
    expect(missingOf(state.stdout)).toBe(missingAfter("0061"));

    const after = { schema: await schema(scratch.sql, { constraints: true }), rows: await tableDigests(scratch.sql) };
    const rerun = await kit(scratch).apply();

    expect(rerun.code).toBe(0);
    expect(printed(rerun)).toEqual(["rehearsal is already at 0061. Nothing was changed."]);
    expect({ schema: await schema(scratch.sql, { constraints: true }), rows: await tableDigests(scratch.sql) }).toEqual(
      after,
    );
    expect(stepLog(dir, "rehearsal").at(-1)).toMatchObject({
      step: "apply",
      result: "ok",
      counts: { migration: "0061", alreadyAt0061: true },
      sha256: { "0061": SHA["0061"] },
    });
    expectNoSecret(run0057, run0058, run0059, run0060, run0061, state, rerun);
  }, 300_000);
});
