// #544: 0057–0061 through the kit when one can't run: apply stops, changing nothing, until the latest export passed a
// rehearsal that recorded that file's SHA256, and a migration that fails part-way leaves the database exactly as it
// was. At the last migration the kit knows, apply has nothing to do. apply-0057-0061.test.ts follows the runs that pass.
import { appendFileSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { deleteGuestRows, localServerUrl, MADE_UP_PASSWORD, makeScratch, type Scratch } from "./test-kit";
import { schema, tableDigests } from "./test-kit-catalog";
import { type Gnupg, MADE_UP_PASSPHRASE, makeGnupg, sha256 } from "./test-kit-exports";
import { type KitRun, makeWorkingFolder, runKit, stepLog } from "./test-kit-run";

const MIGRATIONS = path.resolve(__dirname, "../../src/db/migrations");
const SHA = {
  "0057": sha256(readFileSync(path.join(MIGRATIONS, "0057_request_prd.sql"))),
  "0058": sha256(readFileSync(path.join(MIGRATIONS, "0058_request_prd_pickup.sql"))),
  "0059": sha256(readFileSync(path.join(MIGRATIONS, "0059_standard_metric_switches.sql"))),
  "0060": sha256(readFileSync(path.join(MIGRATIONS, "0060_archive_unused_starter_metrics.sql"))),
  "0061": sha256(readFileSync(path.join(MIGRATIONS, "0061_drop_two_argument_measurement_ready.sql"))),
  "0066": sha256(readFileSync(path.join(MIGRATIONS, "0066_drop_guest_schema.sql"))),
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

/** The arguments of each public request_measurement_ready(), fewest first. */
async function readinessFunctions(sql: Scratch["sql"]): Promise<number[]> {
  const rows = await sql<{ pronargs: number }[]>`
    select p.pronargs from pg_proc p join pg_namespace s on s.oid = p.pronamespace
    where s.nspname = 'public' and p.proname = 'request_measurement_ready' order by p.pronargs`;
  return rows.map((row) => row.pronargs);
}

describe("0057–0061 that can't run", () => {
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
      // The Guest delete script's work, before any export: 0066 refuses the fixtures' Guest rows.
      await deleteGuestRows(scratch.sql);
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
      // The Guest delete script's work, before any export: 0066 refuses the fixtures' Guest rows.
      await deleteGuestRows(scratch.sql);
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
      scratch = await makeScratch({ stopBefore: "0061" });
      // The Guest delete script's work, before any export: 0066 refuses the fixtures' Guest rows.
      await deleteGuestRows(scratch.sql);
    }, 60_000);
    afterAll(async () => scratch?.drop());

    it("stops, changing nothing, until the latest export passed a rehearsal that recorded this 0061", async () => {
      const name = await rehearsedWithAnother(scratch, "0061");
      const before = await unchanged(scratch);

      const run = await kit(scratch).apply();

      expect(run.code).toBe(1);
      expect(printed(run)).toEqual([
        `STOP: The latest export of rehearsal (${name}) hasn't passed a rehearsal with this 0061. Run rehearse rehearsal first.`,
        "Apply: stop. 0061 didn't run. Nothing was changed.",
      ]);
      expect(await unchanged(scratch)).toEqual(before);
      expect(await readinessFunctions(scratch.sql)).toEqual([2, 4]);
      expect(stepLog(dir, "rehearsal").at(-1)).toMatchObject({
        step: "apply",
        result: "stop",
        export: name,
        counts: { migration: "0061" },
        sha256: { "0061": SHA["0061"] },
        detail: "export not rehearsed",
      });
    }, 120_000);

    it("leaves the two-argument function in place when something calls it: 0061 drops it without CASCADE", async () => {
      await exportAndRehearse(scratch);
      // A view that calls it, made after the rehearsal: the drop fails rather than taking the view with it.
      await scratch.sql`
        create view public.kit_test_readiness as select public.request_measurement_ready(null::jsonb, null::text) as ready`;
      try {
        const before = await unchanged(scratch);

        const run = await kit(scratch).apply();

        expect(run.code).toBe(1);
        expect(run.stderr).toMatch(
          /FAILED: 0061 stopped at its first error and was rolled back, so the database is as it was\.[\s\S]*kit_test_readiness/,
        );
        expect(await unchanged(scratch)).toEqual(before);
        expect(await readinessFunctions(scratch.sql)).toEqual([2, 4]);
        expect(stepLog(dir, "rehearsal").at(-1)).toMatchObject({
          step: "apply",
          result: "failed",
          counts: { migration: "0061" },
          sha256: { "0061": SHA["0061"] },
        });
        expectNoSecret(run);
      } finally {
        await scratch.sql`drop view public.kit_test_readiness`;
      }
    }, 120_000);
  });

  describe("at 0066, the last migration the kit knows", () => {
    let scratch: Scratch;
    beforeAll(async () => {
      scratch = await makeScratch();
    }, 60_000);
    afterAll(async () => scratch?.drop());

    it("has nothing to do, with or without an export, and changes nothing", async () => {
      const before = await unchanged(scratch);

      const run = await kit(scratch).apply();

      expect(run.code).toBe(0);
      expect(printed(run)).toEqual(["rehearsal is already at 0066. Nothing was changed."]);
      expect(await unchanged(scratch)).toEqual(before);
      expect(stepLog(dir, "rehearsal")).toMatchObject([
        {
          step: "apply",
          result: "ok",
          counts: { migration: "0066", alreadyAtLast: true },
          sha256: { "0066": SHA["0066"] },
        },
      ]);
    }, 60_000);
  });
});
