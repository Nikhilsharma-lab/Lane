// #413: `restore`, the rollback, run as the runbook runs it: on an environment that went through the whole cutover
// (export, rehearse, apply, check-writes, empty, empty-bucket) and then took Better Auth sign-ups. It checks what the
// database, the folder standing in for the bucket and the step log hold afterwards, never how the kit got there.
// From the emptying on, the kit connects as a role that owns every table in public and isn't a superuser, as
// Supabase's postgres does (on 2026-11-29 Lane Staging refused it session_replication_role).
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  deleteGuestRows,
  handToOwner,
  localServerUrl,
  makeScratch,
  type Owner,
  rewriteDump,
  type Scratch,
} from "./test-kit";
import { keysAndTriggers, tableDigests } from "./test-kit-catalog";
import {
  MADE_UP_PASSPHRASE,
  makeGnupg,
  onlyExport,
  openExport,
  sealExport,
  sha256,
  type Gnupg,
} from "./test-kit-exports";
import { makeWorkingFolder, putFile, runKit, stepLog, type KitRun } from "./test-kit-run";
import { OWNER_CHECK } from "./rollback.mts";

const NEWEST = "2031-01-02 03:04:05.678901+00";

let scratch: Scratch;
let owner: Owner;
let gnupg: Gnupg;
let dir: string;
/** What the environment held when check-writes passed: what a rollback must bring back. */
let atCutover: { rows: Record<string, string>; bucket: Record<string, string>; keysAndTriggers: string[] };

/** Each file in the folder standing in for the bucket, with its content type and bytes. */
function bucketState(folder: string): Record<string, string> {
  let types: Record<string, string> = {};
  try {
    types = JSON.parse(readFileSync(path.join(folder, ".content-types.json"), "utf8"));
  } catch {}
  return Object.fromEntries(
    (readdirSync(folder, { recursive: true, withFileTypes: true }) as import("node:fs").Dirent[])
      .filter((entry) => entry.isFile() && entry.name !== ".content-types.json")
      .map((entry) => {
        const objectPath = path.relative(folder, path.join(entry.parentPath, entry.name));
        return [
          objectPath,
          `${types[objectPath] ?? "(no type)"} ${readFileSync(path.join(folder, objectPath), "base64")}`,
        ];
      })
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  );
}

beforeAll(async () => {
  scratch = await makeScratch({ stopBefore: "0055" });
  // The Guest delete script's work, before any export: 0066 refuses the fixtures' Guest rows.
  await deleteGuestRows(scratch.sql);
  gnupg = makeGnupg();
  dir = makeWorkingFolder();
  await scratch.sql`insert into public.profiles (id, full_name, email, created_at, updated_at)
    values ('user_clerk_era_413', 'Clerk era', 'clerk-era-413@example.test', ${NEWEST}::text::timestamptz, ${NEWEST}::text::timestamptz)`;
  putFile(scratch.folder, "org_a/request_1/brief.pdf", "%PDF made-up 413", "application/pdf");
  putFile(scratch.folder, "org_a/request_2/deep/notes.txt", "made-up notes 413", "text/plain");
  putFile(
    scratch.folder,
    "org_b/request_3/photo.png",
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 255]),
    "image/png",
  );
  const kit = (args: string[], clipboard: string[], env?: Readonly<Record<string, string>>) =>
    runKit(args, { dir, clipboard, env });
  // The whole cutover, as the runbook runs it.
  expect((await kit(["export", "rehearsal", "--folder", scratch.folder], [scratch.url], gnupg.env)).code).toBe(0);
  expect((await kit(["rehearse", "rehearsal"], [localServerUrl()], gnupg.env)).code).toBe(0);
  expect((await kit(["apply", "rehearsal"], [scratch.url])).code).toBe(0);
  expect((await kit(["check-writes", "rehearsal", "--folder", scratch.folder], [scratch.url])).code).toBe(0);
  atCutover = {
    rows: await tableDigests(scratch.sql),
    bucket: bucketState(scratch.folder),
    keysAndTriggers: await keysAndTriggers(scratch.sql),
  };
  expect(atCutover.keysAndTriggers.filter((line) => line.startsWith("foreign key")).length).toBeGreaterThan(10);
  expect(atCutover.keysAndTriggers.filter((line) => line.startsWith("trigger")).length).toBeGreaterThan(10);
  // From here on the kit connects as the tables' owner, which isn't a superuser and may not set the replication role.
  owner = await handToOwner(scratch);
  const [{ rolsuper }] = await owner.sql`select rolsuper from pg_roles where rolname = current_user`;
  expect(rolsuper).toBe(false);
  await expect(
    owner.sql.begin((tx) => tx`select set_config('session_replication_role', 'replica', true)`),
  ).rejects.toThrow(/permission denied to set parameter "session_replication_role"/);
  expect((await kit(["empty", "rehearsal"], [owner.url])).code).toBe(0);
  expect((await kit(["empty-bucket", "rehearsal", "--folder", scratch.folder], [owner.url])).code).toBe(0);
  // Then Better Auth's era: a sign-up with a password, a session, a code and an attachment.
  await scratch.sql`insert into public.profiles (id, full_name, email, email_verified) values ('user_better_auth_413', 'After', 'after-413@example.test', true)`;
  await scratch.sql`insert into public.account (id, account_id, provider_id, user_id, password, updated_at)
    values ('account_413', 'user_better_auth_413', 'credential', 'user_better_auth_413', 'made-up-password-hash-413', now())`;
  await scratch.sql`insert into public.session (id, expires_at, token, updated_at, user_id)
    values ('session_413', now() + interval '1 day', 'made-up-session-token-413', now(), 'user_better_auth_413')`;
  await scratch.sql`insert into public.verification (id, identifier, value, expires_at) values ('verification_413', 'after-413@example.test', '123456', now())`;
  putFile(scratch.folder, "org_new/request_9/after.txt", "made-up Better Auth era file", "text/plain");
}, 240_000);
afterAll(async () => {
  await owner?.sql.end();
  await scratch?.drop();
  gnupg?.close();
  rmSync(dir, { recursive: true, force: true });
});

const restore = () =>
  runKit(["restore", "rehearsal", "--folder", scratch.folder], { dir, clipboard: [owner.url], env: gnupg.env });

function expectNoSecret(...runs: KitRun[]): void {
  const log = readFileSync(path.join(dir, "rehearsal", "steps.log"), "utf8");
  for (const output of [...runs.flatMap((run) => [run.stdout, run.stderr]), log]) {
    expect(output).not.toContain(decodeURIComponent(new URL(scratch.url).password));
    expect(output).not.toContain(MADE_UP_PASSPHRASE);
  }
}

describe("runbook 3.10's check", () => {
  it("reads 0 and 0 for the tables' owner, and counts what anyone else may not do", async () => {
    const tables = Object.keys(atCutover.rows).length;
    const run = async (sql: Scratch["sql"], role?: string) =>
      (
        await sql.begin("read only", async (tx) => {
          if (role) await tx.unsafe(`set local role ${role}`);
          return tx.unsafe(OWNER_CHECK);
        })
      )[0].result;

    expect(await run(owner.sql)).toBe(`tables ${tables}, not owned by you 0, functions you can't run 0`);
    // The local superuser handed its tables over; it may still run every function.
    expect(await run(scratch.sql)).toBe(`tables ${tables}, not owned by you ${tables}, functions you can't run 0`);
    // anon owns nothing, and some functions public's checks call have EXECUTE revoked from PUBLIC.
    expect(await run(scratch.sql, "anon")).toMatch(
      new RegExp(`^tables ${tables}, not owned by you ${tables}, functions you can't run [1-9]\\d*$`),
    );
  });
});

describe("restore", () => {
  it("stops before emptying anything when the archive changed after it was exported", async () => {
    const { folder, name } = onlyExport(dir, "rehearsal");
    const archive = path.join(folder, `${name}.tar.gpg`);
    const bytes = readFileSync(archive);
    writeFileSync(archive, Buffer.concat([bytes, Buffer.from("x")]));
    try {
      const before = { rows: await tableDigests(scratch.sql), bucket: bucketState(scratch.folder) };

      const run = await restore();

      expect(run.code).toBe(1);
      expect(run.stdout).toMatch(/STOP: The archive's SHA256 isn't the one exported/);
      expect(run.stdout).toContain("Restore: stop. Nothing was emptied or restored.");
      expect({ rows: await tableDigests(scratch.sql), bucket: bucketState(scratch.folder) }).toEqual(before);
      expect(stepLog(dir, "rehearsal").at(-1)).toMatchObject({ step: "restore", result: "stop", export: name });
      expectNoSecret(run);
    } finally {
      writeFileSync(archive, bytes);
    }
  }, 60_000);

  it("brings back exactly what the export holds on the schema with 0055, every file with its type, and no Better Auth row; a rerun does the same", async () => {
    const { folder, name } = onlyExport(dir, "rehearsal");
    const record = JSON.parse(readFileSync(path.join(folder, "manifest.json"), "utf8"));

    const run = await restore();

    expect(run.stderr).not.toMatch(/FAILED/);
    expect(run.code).toBe(0);
    expect(run.stdout).toMatch(new RegExp(`Restore: ok\\. rehearsal holds exactly what ${name} holds`));
    // Row for row as it was when check-writes passed, 0055's columns included; Better Auth's tables empty.
    expect(await tableDigests(scratch.sql)).toEqual(atCutover.rows);
    for (const table of ["account", "session", "verification", "member", "invitation", "rate_limit"])
      expect(atCutover.rows[table]).toBe("0:");
    expect(await keysAndTriggers(scratch.sql)).toEqual(atCutover.keysAndTriggers);
    expect(bucketState(scratch.folder)).toEqual(atCutover.bucket);
    expect(Object.keys(atCutover.bucket)).toEqual([
      "org_a/request_1/brief.pdf",
      "org_a/request_2/deep/notes.txt",
      "org_b/request_3/photo.png",
    ]);
    const [{ columns }] =
      await scratch.sql`select count(*)::int as columns from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'email_verified'`;
    expect(columns).toBe(1);
    const rows = Object.fromEntries(
      Object.entries(record.tables).map(([table, summary]) => [table, (summary as { rows: number }).rows]),
    );
    expect(stepLog(dir, "rehearsal").at(-1)).toMatchObject({
      step: "restore",
      result: "ok",
      export: name,
      counts: { tables: rows, files: 3 },
      sha256: { archive: record.archive.sha256, dump: record.dump.sha256 },
    });

    const rerun = await restore();

    expect(rerun.code).toBe(0);
    expect(rerun.stdout).toMatch(/Restore: ok\./);
    expect(await tableDigests(scratch.sql)).toEqual(atCutover.rows);
    expect(await keysAndTriggers(scratch.sql)).toEqual(atCutover.keysAndTriggers);
    expect(bucketState(scratch.folder)).toEqual(atCutover.bucket);
    const [first, second] = stepLog(dir, "rehearsal").filter((line) => line.step === "restore" && line.result === "ok");
    expect({ ...second, at: first.at }).toEqual(first);
    expectNoSecret(run, rerun);
    for (const output of [run.stdout, run.stderr]) expect(output).not.toContain("made-up-password-hash-413");
  }, 120_000);

  it("closes the emptying window: after a rollback, empty and empty-bucket stop until a new export is rehearsed and checked", async () => {
    const { name } = onlyExport(dir, "rehearsal");
    const before = { rows: await tableDigests(scratch.sql), bucket: bucketState(scratch.folder) };

    const runs = [
      await runKit(["empty", "rehearsal"], { dir, clipboard: [owner.url] }),
      await runKit(["empty-bucket", "rehearsal", "--folder", scratch.folder], { dir, clipboard: [owner.url] }),
    ];

    for (const run of runs) {
      expect(run.code).toBe(1);
      expect(run.stdout).toContain(
        `STOP: restore rehearsal ran after ${name} was taken. After a rollback, export, rehearse, apply and check-writes rehearsal again before emptying.`,
      );
    }
    expect({ rows: await tableDigests(scratch.sql), bucket: bucketState(scratch.folder) }).toEqual(before);
    expect(before.rows).toEqual(atCutover.rows);
    expectNoSecret(...runs);
  }, 60_000);
});

/** The tables, the bucket and the public tables' foreign keys and triggers, to show a failed restore left them all. */
async function everything(): Promise<{
  rows: Record<string, string>;
  bucket: Record<string, string>;
  keysAndTriggers: string[];
}> {
  return {
    rows: await tableDigests(scratch.sql),
    bucket: bucketState(scratch.folder),
    keysAndTriggers: await keysAndTriggers(scratch.sql),
  };
}

/** Runs `body` with the export changed by `change` (on its opened copy), then puts the export back as it was. */
async function withChangedExport(
  change: (opened: string, manifest: Record<string, unknown>) => Promise<void>,
  body: () => Promise<void>,
): Promise<void> {
  const { folder, name } = onlyExport(dir, "rehearsal");
  const archive = path.join(folder, `${name}.tar.gpg`);
  const saved = { archive: readFileSync(archive), manifest: readFileSync(path.join(folder, "manifest.json")) };
  const opened = openExport(folder, gnupg);
  const manifest = JSON.parse(readFileSync(path.join(opened, "manifest.json"), "utf8"));
  await change(opened, manifest);
  writeFileSync(path.join(opened, "manifest.json"), JSON.stringify(manifest, null, 2));
  sealExport(folder, opened, gnupg);
  try {
    await body();
  } finally {
    writeFileSync(archive, saved.archive);
    writeFileSync(path.join(folder, "manifest.json"), saved.manifest);
  }
}

describe("a restore that fails partway", () => {
  // Mid-outage, as empty and empty-bucket leave it: what a failed restore must leave exactly as it found it.
  beforeEach(async () => {
    await scratch.sql.unsafe(
      `truncate table ${Object.keys(atCutover.rows)
        .map((table) => `public."${table}"`)
        .join(", ")}`,
    );
    for (const entry of readdirSync(scratch.folder))
      rmSync(path.join(scratch.folder, entry), { recursive: true, force: true });
  });

  it("rolls back when a foreign key can't be added back: the database is as it was, every foreign key and trigger with it", async () => {
    const before = await everything();
    expect(before.keysAndTriggers).toEqual(atCutover.keysAndTriggers);

    await withChangedExport(
      async (opened, manifest) => {
        const dump = path.join(opened, "public.dump");
        // Every request in the export left pointing at a workspace the export doesn't have.
        await rewriteDump(dump, (sql) =>
          sql.begin(async (tx) => {
            await tx`set local session_replication_role = replica`;
            await tx`delete from public.organizations`;
          }),
        );
        const bytes = readFileSync(dump);
        manifest.dump = { file: "public.dump", sha256: sha256(bytes), bytes: bytes.length };
      },
      async () => {
        const run = await restore();

        expect(run.code).toBe(1);
        expect(run.stderr).toContain(
          "FAILED: The export's rows didn't restore and were rolled back: every table in public is empty, and every foreign key and trigger is as it was. Run restore again once what psql said is fixed.",
        );
        expect(run.stderr).toMatch(/violates foreign key constraint/);
        expect(await everything()).toEqual(before);
        expect(stepLog(dir, "rehearsal").at(-1)).toMatchObject({ step: "restore", result: "failed" });
        expectNoSecret(run);
      },
    );
  }, 120_000);

  it("rolls back when a table refuses a row mid-load, without echoing the row; once that is fixed, a rerun restores it all", async () => {
    // A check the export's Clerk-era profile fails, so loading profiles fails after other tables have loaded.
    await scratch.sql`alter table public.profiles add constraint lane_test_refuses_clerk_era check (email <> 'clerk-era-413@example.test')`;
    let run: KitRun;
    try {
      const before = await everything();
      expect(before.keysAndTriggers).toEqual(atCutover.keysAndTriggers);

      run = await restore();

      expect(run.code).toBe(1);
      expect(run.stderr).toContain("FAILED: The export's rows didn't restore and were rolled back");
      expect(run.stderr).toMatch(/violates check constraint "lane_test_refuses_clerk_era"/);
      expect(run.stderr).not.toContain("clerk-era-413@example.test");
      expect(await everything()).toEqual(before);
    } finally {
      await scratch.sql`alter table public.profiles drop constraint lane_test_refuses_clerk_era`;
    }

    const rerun = await restore();

    expect(rerun.code).toBe(0);
    expect(await everything()).toEqual(atCutover);
    expectNoSecret(run, rerun);
  }, 120_000);
});
