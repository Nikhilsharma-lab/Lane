// #516: 0056 through the kit, run as the runbook runs it (state, export, rehearse, apply, restore), against scratch
// databases at 0055. It checks what changed in the database, the folder and the step log: 0056 arrives whole, or
// nothing changes at all, and once it has, the Clerk rollback is refused.
import { appendFileSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { deleteGuestRows, localServerUrl, MADE_UP_PASSWORD, makeScratch, type Scratch } from "./test-kit";
import { rowCounts, schema, tableDigests } from "./test-kit-catalog";
import { MADE_UP_PASSPHRASE, makeGnupg, sha256, type Gnupg } from "./test-kit-exports";
import { makeWorkingFolder, putFile, runKit, snapshotFolder, stepLog, type KitRun } from "./test-kit-run";
import { missingAfter, missingOf } from "./test-kit-migrations";

const MIGRATION_0056 = path.resolve(__dirname, "../../src/db/migrations/0056_drop_profile_avatar_url.sql");
const SHA_0056 = sha256(readFileSync(MIGRATION_0056));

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
  restore: () =>
    runKit(["restore", "rehearsal", "--folder", scratch.folder], { dir, clipboard: [scratch.url], env: gnupg.env }),
});

function expectNoSecret(...runs: KitRun[]): void {
  const log = readFileSync(path.join(dir, "rehearsal", "steps.log"), "utf8");
  for (const output of [...runs.flatMap((run) => [run.stdout, run.stderr]), log]) {
    expect(output).not.toContain(MADE_UP_PASSWORD);
    expect(output).not.toContain(MADE_UP_PASSPHRASE);
  }
}

describe("0056 on a database at 0055 whose export was rehearsed", () => {
  let scratch: Scratch;
  beforeAll(async () => {
    scratch = await makeScratch({ stopBefore: "0056" });
    // The Guest delete script's work, before any export: 0066 refuses the fixtures' Guest rows.
    await deleteGuestRows(scratch.sql);
    putFile(scratch.folder, "org_a/request_1/brief.pdf", "%PDF made-up 516", "application/pdf");
  }, 60_000);
  afterAll(async () => scratch?.drop());

  it("state reports 0056 missing; rehearse drills the rollback on the export as taken, then applies 0056 to the copy and logs its SHA256", async () => {
    const state = await kit(scratch).state();
    expect(state.code).toBe(0);
    expect(state.stdout).toMatch(/^Latest migration: 0055$/m);
    // 0056 first, then every migration the kit probes after it.
    expect(missingOf(state.stdout)).toBe(missingAfter("0055"));
    expect(missingAfter("0055")).toMatch(/^0056\b/);

    expect((await kit(scratch).export()).code).toBe(0);
    const run = await kit(scratch).rehearse();

    expect(run.code).toBe(0);
    expect(run.stdout).toMatch(
      /Rollback drill: restore the export into the copy and check it again: ok\nThe export already has 0055\.\nApply 0055 to the copy: ok\nApply 0056 to the copy: ok\n/,
    );
    // Then 0057–0061 (#544), 0062–0064 (#630), 0065 (#661) and 0066 (#668), which apply-0057-0061.test.ts and
    // apply-0062-0066.test.ts follow.
    expect(run.stdout).toMatch(/Rehearse: ok\. [^\n]*the copy reached 0066\./);
    const line = stepLog(dir, "rehearsal").at(-1);
    expect(line).toMatchObject({
      step: "rehearse",
      result: "ok",
      counts: {
        copyMigration: "0066",
        appliedToCopy: ["0056", "0057", "0058", "0059", "0060", "0061", "0062", "0063", "0064", "0065", "0066"],
      },
      sha256: { "0056": SHA_0056 },
    });
    expect(Object.keys(line?.sha256 as object)).not.toContain("0055");
    expectNoSecret(state, run);
  }, 120_000);

  it("apply brings it to 0056 whole, every row still there; state shows 0056; the next run goes on to 0057", async () => {
    expect((await kit(scratch).export()).code).toBe(0);
    expect((await kit(scratch).rehearse()).code).toBe(0);
    const before = { schema: await schema(scratch.sql), rows: await tableDigests(scratch.sql) };
    expect(before.schema).toContain("column profiles.avatar_url");

    const run = await kit(scratch).apply();

    expect(run.code).toBe(0);
    expect(run.stdout).toContain("Apply: ok. rehearsal is at 0056. Next: state rehearsal.");
    expect(await schema(scratch.sql)).toEqual(before.schema.filter((item) => item !== "column profiles.avatar_url"));
    expect(rowCounts(await tableDigests(scratch.sql))).toEqual(rowCounts(before.rows));
    expect(stepLog(dir, "rehearsal").at(-1)).toMatchObject({
      step: "apply",
      result: "ok",
      counts: { migration: "0056", avatarUrls: 0 },
      sha256: { "0056": SHA_0056 },
    });
    expect(stepLog(dir, "rehearsal").at(-1)?.at).toMatch(/^\d{4}-\d\d-\d\dT/);

    const state = await kit(scratch).state();
    expect(state.stdout).toMatch(/^Latest migration: 0056$/m);
    // Nothing up to 0056 is missing; only the migrations after it, which later runs apply.
    expect(missingOf(state.stdout)).toBe(missingAfter("0056"));
    expect(missingOf(state.stdout)).not.toMatch(/\b0056\b/);

    // One migration per run: the next goes on to 0057 and never runs 0056 again.
    const next = await kit(scratch).apply();

    expect(next.code).toBe(0);
    expect(next.stdout).toContain("Apply: ok. rehearsal is at 0057. Next: apply rehearsal.");
    expect(next.stdout).not.toMatch(/Applying 0056/);
    expect(stepLog(dir, "rehearsal").at(-1)).toMatchObject({
      step: "apply",
      result: "ok",
      counts: { migration: "0057" },
    });
    expectNoSecret(run, state, next);
  }, 180_000);

  it("restore then stops before emptying anything: the Clerk rollback ended with 0056", async () => {
    expect((await kit(scratch).export()).code).toBe(0);
    const before = {
      schema: await schema(scratch.sql),
      rows: await tableDigests(scratch.sql),
      folder: snapshotFolder(scratch.folder),
    };

    const run = await kit(scratch).restore();

    expect(run.code).toBe(1);
    expect(run.stdout).toContain(
      "STOP: rehearsal is at 0056, and the Clerk rollback ended with 0056: the Clerk build can't run on this schema. Fix forward.",
    );
    expect(run.stdout).toContain("Restore: stop. Nothing was emptied or restored.");
    expect(run.stdout).not.toMatch(/Decrypting/);
    expect({
      schema: await schema(scratch.sql),
      rows: await tableDigests(scratch.sql),
      folder: snapshotFolder(scratch.folder),
    }).toEqual(before);
    expect(stepLog(dir, "rehearsal").at(-1)).toMatchObject({ step: "restore", result: "stop" });
    expectNoSecret(run);
  }, 120_000);
});

describe("0056 that can't run", () => {
  let scratch: Scratch;
  beforeAll(async () => {
    scratch = await makeScratch({ stopBefore: "0056" });
    // The Guest delete script's work, before any export: 0066 refuses the fixtures' Guest rows.
    await deleteGuestRows(scratch.sql);
  }, 60_000);
  afterAll(async () => scratch?.drop());

  const unchanged = async () => ({ schema: await schema(scratch.sql), rows: await tableDigests(scratch.sql) });

  it("stops, changing nothing, until the latest export passed a rehearsal that recorded this 0056", async () => {
    expect((await kit(scratch).export()).code).toBe(0);
    const name = stepLog(dir, "rehearsal").at(-1)?.export;
    // A rehearsal of this export that proved a different 0056.
    appendFileSync(
      path.join(dir, "rehearsal", "steps.log"),
      `${JSON.stringify({ at: new Date().toISOString(), environment: "rehearsal", step: "rehearse", result: "ok", export: name, sha256: { "0056": "0".repeat(64) } })}\n`,
    );
    const before = await unchanged();

    const run = await kit(scratch).apply();

    expect(run.code).toBe(1);
    expect(run.stdout).toContain(
      `STOP: The latest export of rehearsal (${name}) hasn't passed a rehearsal with this 0056. Run rehearse rehearsal first.`,
    );
    expect(run.stdout).toContain("Apply: stop. 0056 didn't run. Nothing was changed.");
    expect(await unchanged()).toEqual(before);
    expect(stepLog(dir, "rehearsal").at(-1)).toMatchObject({
      step: "apply",
      result: "stop",
      counts: { migration: "0056" },
      sha256: { "0056": SHA_0056 },
    });
  }, 120_000);

  it("stops, changing nothing, on a profile with an avatar_url, and prints only how many", async () => {
    expect((await kit(scratch).export()).code).toBe(0);
    expect((await kit(scratch).rehearse()).code).toBe(0);
    await scratch.sql`insert into public.profiles (id, full_name, email, avatar_url) values
      ('user_avatar_516_1', 'One', 'avatar-516-1@example.test', 'https://img.example.test/one-516.png'),
      ('user_avatar_516_2', 'Two', 'avatar-516-2@example.test', 'two-516'),
      ('user_avatar_516_3', 'Three', 'avatar-516-3@example.test', ' ')`;
    try {
      const before = await unchanged();

      const run = await kit(scratch).apply();

      expect(run.code).toBe(1);
      expect(run.stdout).toContain(
        "STOP: profiles.avatar_url holds a value in 2 row(s). 0056 drops the column only when every value is null or blank.",
      );
      expect(run.stdout).toContain("Apply: stop. 0056 didn't run. Nothing was changed.");
      for (const output of [run.stdout, run.stderr, readFileSync(path.join(dir, "rehearsal", "steps.log"), "utf8")])
        expect(output).not.toMatch(/user_avatar_516|avatar-516|img\.example\.test|two-516/);
      expect(await unchanged()).toEqual(before);
      expect(stepLog(dir, "rehearsal").at(-1)).toMatchObject({
        step: "apply",
        result: "stop",
        counts: { migration: "0056", avatarUrls: 2 },
        sha256: { "0056": SHA_0056 },
      });

      // The rehearsal of an export that holds one stops the same way, before 0056 reaches the copy.
      expect((await kit(scratch).export()).code).toBe(0);
      const rehearsal = await kit(scratch).rehearse();
      expect(rehearsal.code).toBe(1);
      expect(rehearsal.stdout).toContain(
        "STOP: profiles.avatar_url holds a value in 2 row(s). 0056 drops the column only when every value is null or blank.",
      );
      expect(rehearsal.stdout).toMatch(/Rehearse: stop/);
    } finally {
      await scratch.sql`delete from public.profiles where id like 'user_avatar_516_%'`;
    }
  }, 180_000);

  it("leaves the database exactly as it was when a statement in 0056 fails", async () => {
    expect((await kit(scratch).export()).code).toBe(0);
    expect((await kit(scratch).rehearse()).code).toBe(0);
    // A view on the column, made after the rehearsal: 0056's DROP COLUMN fails.
    await scratch.sql`create view public.avatar_516 as select avatar_url from public.profiles`;
    try {
      const before = await unchanged();

      const run = await kit(scratch).apply();

      expect(run.code).toBe(1);
      expect(run.stderr).toMatch(
        /FAILED: 0056 stopped at its first error and was rolled back, so the database is as it was\.[\s\S]*depend/,
      );
      expect(await unchanged()).toEqual(before);
      expect(stepLog(dir, "rehearsal").at(-1)).toMatchObject({
        step: "apply",
        result: "failed",
        counts: { migration: "0056" },
        sha256: { "0056": SHA_0056 },
      });
      expectNoSecret(run);
    } finally {
      await scratch.sql`drop view public.avatar_516`;
    }
  }, 180_000);
});
