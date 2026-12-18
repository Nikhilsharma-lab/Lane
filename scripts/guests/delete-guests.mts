// #662 (spec #660, "The delete script"): deletes today's Guests and everything they filed. A one-off: Nikhil runs it
// once on Lane Staging, then once on production, from the repository root. How to run it: scripts/guests/README.md.
//
//   node scripts/guests/delete-guests.mts --env .env.staging.local            # dry run: counts, deletes nothing
//   node scripts/guests/delete-guests.mts --env .env.staging.local --delete   # deletes, after you type the environment
//
// The env file holds that project's NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY (Lane's server env), and its
// session connection string as DATABASE_URL (or STAGING_DATABASE_URL, as .env.staging.local has it). Its project says
// which environment the run is on, and the database must be that project's. What it deletes: delete-guests.sql.
//
// Exit codes: 0 done (or a dry run); 1 something is left, or it failed; 2 refused or misused, nothing touched.
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { createClient } from "@supabase/supabase-js";
import { parse } from "dotenv";
import { BUCKET } from "../cutover/bucket.mts";
import { connect } from "../cutover/database.mts";
import { databaseTarget, ENVIRONMENT_NAMES, PROJECT_REFS, Refusal } from "../cutover/environments.mts";
import { postgresGuests, storageAttachments, type RemoveApi } from "./clients.mts";
import { deleteGuests } from "./deletion.mts";

const USAGE =
  "Usage: node scripts/guests/delete-guests.mts --env <file> [--delete]\n" +
  "  Without --delete it is a dry run: it counts what it would delete and deletes nothing.";

function refuse(message: string): never {
  console.error(`${message}\n${USAGE}`);
  process.exit(2);
}

const args = process.argv.slice(2);
for (const [at, arg] of args.entries())
  if (arg.startsWith("--") ? !["--env", "--delete"].includes(arg) : args[at - 1] !== "--env")
    refuse(`Not an option: ${arg}`);
const at = args.indexOf("--env");
const envFile = at === -1 ? refuse("Say which project with --env.") : args[at + 1];
if (!envFile || envFile.startsWith("--")) refuse("--env needs a value.");
const really = args.includes("--delete");

let env: Record<string, string>;
try {
  env = parse(readFileSync(envFile));
} catch (error) {
  refuse(`Couldn't read ${envFile}: ${(error as NodeJS.ErrnoException).code ?? (error as Error).message}`);
}
const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
const key = env.SUPABASE_SECRET_KEY?.trim() ?? "";
const databaseUrl = (env.DATABASE_URL || env.STAGING_DATABASE_URL || "").trim();
const ref = /^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/.exec(url)?.[1];
const environment = (Object.keys(PROJECT_REFS) as (keyof typeof PROJECT_REFS)[]).find(
  (name) => PROJECT_REFS[name] === ref,
);
if (!environment) refuse(`${envFile}'s NEXT_PUBLIC_SUPABASE_URL is neither Lane Staging's nor production's project.`);
if (!key) refuse(`${envFile} has no SUPABASE_SECRET_KEY.`);
if (!/^postgres(ql)?:\/\//.test(databaseUrl))
  refuse(`${envFile} has no DATABASE_URL (or STAGING_DATABASE_URL) starting postgresql://.`);
let target: ReturnType<typeof databaseTarget>;
try {
  target = databaseTarget(environment, databaseUrl);
} catch (error) {
  if (error instanceof Refusal) refuse(`${envFile}'s database: ${error.message}`);
  throw error;
}
if (really && !process.stdin.isTTY) refuse("--delete asks before it deletes, so it needs a terminal.");

const name = ENVIRONMENT_NAMES[environment];
const sql = connect(target);
const bucket = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } }).storage.from(
  BUCKET,
) as unknown as RemoveApi;
const prompt = really ? createInterface({ input: process.stdin, output: process.stdout }) : undefined;

let exitCode = 1;
try {
  const outcome = await deleteGuests({
    environment,
    database: postgresGuests(sql, `${name}'s database (${ref})`),
    storage: storageAttachments(bucket, `${BUCKET} in ${name} (${ref})`),
    delete: really,
    ask: (question) => prompt?.question(question) ?? Promise.resolve(""),
    print: (line) => console.log(line),
  });
  exitCode = { done: 0, failed: 1, refused: 2 }[outcome];
} catch (error) {
  console.error(`Stopped: ${(error as Error).message}`);
} finally {
  prompt?.close();
  await sql.end();
}
process.exit(exitCode);
