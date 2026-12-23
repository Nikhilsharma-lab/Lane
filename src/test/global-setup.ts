import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "path";
import { buildLocalBaseline } from "./local-baseline";
import { migrationPlan } from "./migration-plan";
import { requireTestDatabase } from "./test-database";
import { acquireTestRunLock } from "./test-run-lock";

const BASELINE_PATH = path.resolve(__dirname, "../db/baseline.sql");
/** The demo workspace's slug (`WORKSPACE` in scripts/seed/demo-write.ts; global-setup.test.ts holds the two equal). */
export const DEMO_WORKSPACE_SLUG = "copperline-demo";

function getPgBinDir(): string {
  const candidates = ["/opt/homebrew/opt/postgresql@17/bin", "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin"];
  for (const dir of candidates) {
    try {
      execFileSync(`${dir}/psql`, ["--version"], { stdio: "pipe" });
      return dir;
    } catch {}
  }
  throw new Error("[test-setup] psql not found. Install PostgreSQL: brew install postgresql@17");
}

export async function setup() {
  const target = requireTestDatabase(process.env.DATABASE_URL);
  const url = new URL(target.url);

  // The reset and the tests must use the same target. Never inherit libpq
  // service/host/options settings or interpolate credentials into a shell.
  const DB_NAME = url.pathname.slice(1);
  const username = decodeURIComponent(url.username);
  const password = decodeURIComponent(url.password);
  // Validate the canonical prerequisites before any destructive subprocess.
  const baseline = buildLocalBaseline(readFileSync(BASELINE_PATH, "utf8"));
  const plan = migrationPlan();
  const env: NodeJS.ProcessEnv = {
    ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("PG"))),
    NODE_ENV: process.env.NODE_ENV,
  };
  env.PGPASSWORD = password;
  env.PGPASSFILE = path.join(__dirname, ".no-test-password-file");
  const connection = ["--host", url.hostname, "--port", url.port || "5432", "--username", username, "--no-password"];
  const ownership = acquireTestRunLock(target);
  try {
    const pgBin = getPgBinDir();
    const run = (binary: string, args: string[], input?: string) =>
      execFileSync(`${pgBin}/${binary}`, [...connection, ...args], { env, input, stdio: "pipe" });
    const sql = (args: string[], input?: string) =>
      run("psql", ["-X", "-v", "ON_ERROR_STOP=1", "--dbname", DB_NAME, ...args], input);

    // A browser walk seeds the demo workspace and signs its people in. A reset in the middle of one deletes both
    // (#696), so it waits for a word that the walk is over. A database that isn't there yet has nothing to lose.
    let holdsDemo = false;
    try {
      const found = sql(["-At", "-c", `select 1 from organizations where slug = '${DEMO_WORKSPACE_SLUG}'`]);
      holdsDemo = found.toString().trim() === "1";
    } catch {}
    if (holdsDemo && process.env.LANE_TEST_RESET_DEMO !== "1")
      throw new Error(
        `[test-setup] ${DB_NAME} holds the demo workspace (pnpm seed:demo local), so a browser walk may be using it. A reset deletes it and signs its people out. Finish the walk, then run again with LANE_TEST_RESET_DEMO=1.`,
      );

    run("dropdb", ["--if-exists", DB_NAME]);
    run("createdb", [DB_NAME]);
    // Supabase creates the anon and authenticated roles in every project, and
    // 0028_request_agreements.sql revokes from them directly. A bare PostgreSQL
    // (CI's postgres:17 service) has neither, so create them, only when missing
    // and never with a login. Roles are cluster-wide; this runs over the same
    // validated lane_test connection as every other statement. Earlier
    // migrations guard their grants with IF EXISTS and are unaffected.
    sql([
      "-c",
      "DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF; IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF; END $$",
    ]);
    sql([], baseline);
    // Do not let a hosted-project convenience trigger hide missing RLS in the
    // canonical migrations. Fresh databases must be protected by the SQL itself.
    sql(["-c", "DROP EVENT TRIGGER IF EXISTS ensure_rls"]);
    // Every migration from 0013, each after the fixtures it must find (migration-plan.ts).
    for (const file of plan) sql(["-f", file]);

    const migrations = plan
      .filter((file) => file.includes("/db/migrations/"))
      .map((file) => path.basename(file, ".sql").slice(0, 4));
    console.log(
      `[test-setup] ${DB_NAME} reset from canonical local prerequisites + migrations ${migrations[0]}–${migrations.at(-1)} + test fixtures (not a hosted restore)`,
    );
    // Vitest invokes the returned teardown only after all workers finish.
    return ownership.release;
  } catch (error) {
    ownership.release();
    throw error;
  }
}
