// #544: 0057–0060 through the kit, run as the runbook runs it (state, export, rehearse, then apply once per
// migration), against a scratch database at 0056 that holds the starter metrics 0060 decides on. Each run applies one
// migration, after its pre-check, or nothing changes at all: 0057–0059 change no rows, and 0060 archives exactly the
// starter metrics it said it would, in each workspace.
import { appendFileSync, readFileSync, rmSync } from "node:fs";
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

/** Starter metrics Lane archived (an authorless archive entry), by workspace. */
async function archivedByLane(sql: Scratch["sql"]): Promise<Record<string, number>> {
  const rows = await sql<{ org_id: string; starters: number }[]>`
    select org_id, count(*)::int as starters from public.metric_definition_history
    where kind = 'archived' and author_id is null group by org_id order by org_id`;
  return Object.fromEntries(rows.map((row) => [row.org_id, row.starters]));
}

describe("0057–0060 on a database at 0056 whose export was rehearsed", () => {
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

  it("state reports 0057–0060 missing; rehearse brings the copy to 0060 and logs each file's SHA256", async () => {
    const state = await kit(scratch).state();
    expect(state.stdout).toMatch(/^Latest migration: 0056$/m);
    expect(missingOf(state.stdout)).toBe("0057, 0058, 0059, 0060");
    expect(missingAfter("0056")).toBe("0057, 0058, 0059, 0060");

    expect((await kit(scratch).export()).code).toBe(0);
    const run = await kit(scratch).rehearse();

    expect(run.code).toBe(0);
    expect(run.stdout).toMatch(
      /The export already has 0056\.\nApply 0056 to the copy: ok\nApply 0057 to the copy: ok\nApply 0058 to the copy: ok\nApply 0059 to the copy: ok\nApply 0060 to the copy: ok\n/,
    );
    expect(run.stdout).toMatch(/Rehearse: ok\. [^\n]*the copy reached 0060\./);
    expect(stepLog(dir, "rehearsal").at(-1)).toMatchObject({
      step: "rehearse",
      result: "ok",
      counts: { copyMigration: "0060", appliedToCopy: ["0057", "0058", "0059", "0060"] },
      sha256: SHA,
    });
    expectNoSecret(state, run);
  }, 120_000);

  it("apply brings it to 0057, 0058, 0059 and 0060, one per run, each after its pre-check; a fifth run changes nothing", async () => {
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
    const ready = await scratch.sql`
      select pronargs from pg_proc where proname = 'request_measurement_ready' order by pronargs`;
    expect(ready.map((row) => row.pronargs)).toEqual([2, 4]);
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
      "Apply: ok. rehearsal is at 0060. Next: state rehearsal.",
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
    const state = await kit(scratch).state();
    expect(state.stdout).toMatch(/^Latest migration: 0060$/m);
    expect(missingOf(state.stdout)).toBe("none");

    const after = { schema: await schema(scratch.sql, { constraints: true }), rows: await tableDigests(scratch.sql) };
    const rerun = await kit(scratch).apply();

    expect(rerun.code).toBe(0);
    expect(printed(rerun)).toEqual(["rehearsal is already at 0060. Nothing was changed."]);
    expect({ schema: await schema(scratch.sql, { constraints: true }), rows: await tableDigests(scratch.sql) }).toEqual(
      after,
    );
    expect(stepLog(dir, "rehearsal").at(-1)).toMatchObject({
      step: "apply",
      result: "ok",
      counts: { migration: "0060", alreadyAt0060: true },
      sha256: { "0060": SHA["0060"] },
    });
    expectNoSecret(run0057, run0058, run0059, run0060, state, rerun);
  }, 300_000);
});

describe("0057–0060 that can't run", () => {
  const unchanged = async (scratch: Scratch) => ({
    schema: await schema(scratch.sql, { constraints: true }),
    rows: await tableDigests(scratch.sql),
  });

  /** The latest export, and a passing rehearsal of it logged as if it had proved a different `migration`. */
  async function rehearsedWithAnother(scratch: Scratch, migration: keyof typeof SHA): Promise<string> {
    expect((await kit(scratch).export()).code).toBe(0);
    const name = String(stepLog(dir, "rehearsal").at(-1)?.export);
    appendFileSync(
      path.join(dir, "rehearsal", "steps.log"),
      `${JSON.stringify({ at: new Date().toISOString(), environment: "rehearsal", step: "rehearse", result: "ok", export: name, sha256: { ...SHA, [migration]: "0".repeat(64) } })}\n`,
    );
    return name;
  }

  describe("at 0056", () => {
    let scratch: Scratch;
    beforeAll(async () => {
      scratch = await makeScratch({ stopBefore: "0057" });
    }, 60_000);
    afterAll(async () => scratch?.drop());

    it("stops, changing nothing, until the latest export passed a rehearsal that recorded this 0057", async () => {
      const name = await rehearsedWithAnother(scratch, "0057");
      const before = await unchanged(scratch);

      const run = await kit(scratch).apply();

      expect(run.code).toBe(1);
      expect(printed(run)).toEqual([
        `STOP: The latest export of rehearsal (${name}) hasn't passed a rehearsal with this 0057. Run rehearse rehearsal first.`,
        "Apply: stop. 0057 didn't run. Nothing was changed.",
      ]);
      expect(await unchanged(scratch)).toEqual(before);
      expect(stepLog(dir, "rehearsal").at(-1)).toMatchObject({
        step: "apply",
        result: "stop",
        export: name,
        counts: { migration: "0057" },
        sha256: { "0057": SHA["0057"] },
        detail: "export not rehearsed",
      });
    }, 120_000);

    it("leaves the database exactly as it was when a statement in 0057 fails", async () => {
      await exportAndRehearse(scratch);
      // A column 0057 also adds, made after the rehearsal: its second statement fails, after the unique constraint.
      await scratch.sql`alter table public.requests add column prd_attachment_id uuid`;
      try {
        const before = await unchanged(scratch);

        const run = await kit(scratch).apply();

        expect(run.code).toBe(1);
        expect(run.stderr).toMatch(
          /FAILED: 0057 stopped at its first error and was rolled back, so the database is as it was\.[\s\S]*prd_attachment_id/,
        );
        expect(await unchanged(scratch)).toEqual(before);
        expect(before.schema).not.toContain("constraint request_attachments_id_request_unique");
        expect(stepLog(dir, "rehearsal").at(-1)).toMatchObject({
          step: "apply",
          result: "failed",
          counts: { migration: "0057" },
          sha256: { "0057": SHA["0057"] },
        });
        expectNoSecret(run);
      } finally {
        await scratch.sql`alter table public.requests drop column prd_attachment_id`;
      }
    }, 120_000);
  });

  describe("at 0059", () => {
    let scratch: Scratch;
    beforeAll(async () => {
      scratch = await makeScratch({ stopBefore: "0060" });
      await scratch.sql.unsafe(readFileSync(STARTER_FIXTURES, "utf8"));
    }, 60_000);
    afterAll(async () => scratch?.drop());

    it("stops before counting or archiving anything until the latest export passed a rehearsal that recorded this 0060", async () => {
      const name = await rehearsedWithAnother(scratch, "0060");
      const before = await unchanged(scratch);

      const run = await kit(scratch).apply();

      expect(run.code).toBe(1);
      expect(printed(run)).toEqual([
        `STOP: The latest export of rehearsal (${name}) hasn't passed a rehearsal with this 0060. Run rehearse rehearsal first.`,
        "Apply: stop. 0060 didn't run. Nothing was changed.",
      ]);
      expect(await unchanged(scratch)).toEqual(before);
      expect(stepLog(dir, "rehearsal").at(-1)).toMatchObject({
        step: "apply",
        result: "stop",
        counts: { migration: "0060" },
        sha256: { "0060": SHA["0060"] },
      });
    }, 120_000);
  });

  describe("at 0060", () => {
    let scratch: Scratch;
    beforeAll(async () => {
      scratch = await makeScratch();
    }, 60_000);
    afterAll(async () => scratch?.drop());

    it("has nothing to do, with or without an export, and changes nothing", async () => {
      const before = await unchanged(scratch);

      const run = await kit(scratch).apply();

      expect(run.code).toBe(0);
      expect(printed(run)).toEqual(["rehearsal is already at 0060. Nothing was changed."]);
      expect(await unchanged(scratch)).toEqual(before);
      expect(stepLog(dir, "rehearsal")).toMatchObject([
        {
          step: "apply",
          result: "ok",
          counts: { migration: "0060", alreadyAt0060: true },
          sha256: { "0060": SHA["0060"] },
        },
      ]);
    }, 60_000);
  });
});
