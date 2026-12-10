import { execFileSync } from "node:child_process";
import path from "node:path";
import postgres from "postgres";
import { migrationPlan } from "@/test/migration-plan";
import { requireTestDatabase } from "@/test/test-database";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { makeScratch, type Scratch } from "../../scripts/cutover/test-kit";
import { rowCounts, schema as publicSchema, tableDigests } from "../../scripts/cutover/test-kit-catalog";

/**
 * Migration 0056 (#516, spec #514): drops `profiles.avatar_url`, the Clerk-era column nothing has read or written
 * since increment 5, and nothing else. It refuses, changing nothing, while any profile holds a value in it.
 */
const MIGRATION = "0056_drop_profile_avatar_url.sql";
const MIGRATION_FILE = path.resolve(__dirname, "migrations", MIGRATION);

let sql: ReturnType<typeof postgres>;

beforeAll(() => {
  requireTestDatabase(process.env.DATABASE_URL);
  sql = postgres(process.env.DATABASE_URL!, { max: 1, prepare: false, onnotice: () => {} });
});
afterAll(async () => sql?.end());

const columns = async (db: ReturnType<typeof postgres>, table: string) =>
  (
    await db<{ column_name: string }[]>`
      select column_name from information_schema.columns
      where table_schema = 'public' and table_name = ${table} order by column_name`
  ).map((row) => row.column_name);

/** Every public column, index and constraint, to show 0056 drops one column and touches nothing else. */
const schema = (db: Scratch["sql"]) => publicSchema(db, { constraints: true });

describe("lane_test after the reset", () => {
  it("runs 0056 straight after 0055", () => {
    // Later migrations may follow; 0056 is the one right after 0055, and the plan runs it once.
    const names = migrationPlan().map((file) => path.basename(file));
    const at = names.indexOf("0055_better_auth.sql");
    expect(at).toBeGreaterThanOrEqual(0);
    expect(names.slice(at, at + 2)).toEqual(["0055_better_auth.sql", MIGRATION]);
    expect(names.filter((name) => name.startsWith("0056_"))).toEqual([MIGRATION]);
  });

  it("has no profiles.avatar_url", async () => {
    expect(await columns(sql, "profiles")).not.toContain("avatar_url");
  });

  it("keeps everything 0055 added", async () => {
    expect(await columns(sql, "profiles")).toEqual(
      expect.arrayContaining(["email_verified", "image", "last_workspace_id"]),
    );
    expect(await columns(sql, "organizations")).toEqual(expect.arrayContaining(["logo", "metadata"]));
    const [{ tables, unique_email }] = await sql<{ tables: number; unique_email: boolean }[]>`
      select
        (select count(*)::int from information_schema.tables where table_schema = 'public'
          and table_name in ('session', 'account', 'verification', 'member', 'invitation', 'rate_limit')) as tables,
        to_regclass('public.profiles_email_unique') is not null as unique_email`;
    expect({ tables, unique_email }).toEqual({ tables: 6, unique_email: true });
  });
});

describe("0056 on a database at 0055", () => {
  let scratch: Scratch;
  beforeEach(async () => {
    scratch = await makeScratch({ stopBefore: "0056" });
  }, 60_000);
  afterEach(async () => scratch?.drop());

  /** Runs the file as the cutover kit does: psql, stopping at its first error. */
  const run0056 = () =>
    execFileSync("psql", [scratch.url, "-X", "-q", "-v", "ON_ERROR_STOP=1", "-f", MIGRATION_FILE], {
      env: { PATH: process.env.PATH, NODE_ENV: process.env.NODE_ENV },
      stdio: "pipe",
    });

  it("raises on a profile with an avatar_url, naming only the count, and leaves the database as it was", async () => {
    await scratch.sql`insert into public.profiles (id, full_name, email, avatar_url) values
      ('avatar_0056_1', 'One', 'one-0056@example.test', 'https://img.example.test/one.png'),
      ('avatar_0056_2', 'Two', 'two-0056@example.test', null),
      ('avatar_0056_3', 'Three', 'three-0056@example.test', '  ')`;
    const before = { schema: await schema(scratch.sql), rows: await tableDigests(scratch.sql) };

    let stderr = "";
    try {
      run0056();
    } catch (error) {
      stderr = String((error as { stderr: Buffer }).stderr);
    }

    expect(stderr).toMatch(/profiles\.avatar_url holds a value in 1 row\(s\)/);
    expect(stderr).not.toMatch(/avatar_0056_1|img\.example\.test/);
    expect({ schema: await schema(scratch.sql), rows: await tableDigests(scratch.sql) }).toEqual(before);
  });

  it("drops the column when every value is null or blank, and nothing else", async () => {
    await scratch.sql`insert into public.profiles (id, full_name, email, avatar_url) values
      ('avatar_0056_2', 'Two', 'two-0056@example.test', null),
      ('avatar_0056_3', 'Three', 'three-0056@example.test', ''),
      ('avatar_0056_4', 'Four', 'four-0056@example.test', '  ')`;
    const before = await schema(scratch.sql);
    const rows = rowCounts(await tableDigests(scratch.sql));

    run0056();

    expect(before).toContain("column profiles.avatar_url");
    expect(await schema(scratch.sql)).toEqual(before.filter((item) => item !== "column profiles.avatar_url"));
    expect(rowCounts(await tableDigests(scratch.sql))).toEqual(rows);
  });
});
