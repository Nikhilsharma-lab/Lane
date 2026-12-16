// #640 (spec #631, #595 item 11): deletes Bug reports Lane no longer keeps. Nikhil runs it monthly, once per
// environment, from the repository root; nothing runs it on a schedule.
//
//   node scripts/bug-reports/delete-reports.mts --env .env.staging.local            # dry run: lists, deletes nothing
//   node scripts/bug-reports/delete-reports.mts --env .env.staging.local --delete   # deletes, after you type the environment
//   node scripts/bug-reports/delete-reports.mts --env <file> --email <address>      # one person's reports (account deletion)
//   node scripts/bug-reports/delete-reports.mts --env .env.staging.local --as-of 2027-03-20   # Lane Staging only: as if then
//
// The env file holds that project's NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY (Lane's server env); its project
// says which environment the run is on. The reports come through Nikhil's own `gh` login, which can delete issues in
// lane-bug-reports because he owns it. What it deletes: scripts/bug-reports/deletion.mts and
// docs/operations/bug-reports.md ("Deleting reports").
//
// Exit codes: 0 done (or a dry run); 1 something wasn't deleted, or it failed; 2 refused or misused, nothing touched.
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { promisify } from "node:util";
import { createClient } from "@supabase/supabase-js";
import { parse } from "dotenv";
import { BUCKET } from "../cutover/bucket.mts";
import { PROJECT_REFS } from "../cutover/environments.mts";
import { ghReportsRepo, storageReportFiles, type StorageApi } from "./clients.mts";
import { deleteBugReports } from "./deletion.mts";

const USAGE =
  "Usage: node scripts/bug-reports/delete-reports.mts --env <file> [--delete] [--email <address>] [--as-of <YYYY-MM-DD>]\n" +
  "  Without --delete it is a dry run: it lists what it would delete and deletes nothing.";

function refuse(message: string): never {
  console.error(`${message}\n${USAGE}`);
  process.exit(2);
}

const args = process.argv.slice(2);
const value = (flag: string) => {
  const at = args.indexOf(flag);
  if (at === -1) return undefined;
  const given = args[at + 1];
  if (!given || given.startsWith("--")) refuse(`${flag} needs a value.`);
  return given;
};
const taking = ["--env", "--email", "--as-of"];
for (const [at, arg] of args.entries())
  if (arg.startsWith("--") ? ![...taking, "--delete"].includes(arg) : !taking.includes(args[at - 1] ?? ""))
    refuse(`Not an option: ${arg}`);

const envFile = value("--env") ?? refuse("Say which project with --env.");
const email = value("--email");
const really = args.includes("--delete");
if (email !== undefined && !/^[^\s@]+@[^\s@]+$/.test(email)) refuse("--email takes one address.");
const asOf = value("--as-of");
if (asOf !== undefined && (!/^\d{4}-\d{2}-\d{2}$/.test(asOf) || Number.isNaN(Date.parse(`${asOf}T12:00:00Z`))))
  refuse("--as-of takes a date: YYYY-MM-DD.");

let env: Record<string, string>;
try {
  env = parse(readFileSync(envFile));
} catch (error) {
  refuse(`Couldn't read ${envFile}: ${(error as NodeJS.ErrnoException).code ?? (error as Error).message}`);
}
const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
const key = env.SUPABASE_SECRET_KEY?.trim() ?? "";
const ref = /^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/.exec(url)?.[1];
const environment = (Object.keys(PROJECT_REFS) as (keyof typeof PROJECT_REFS)[]).find(
  (name) => PROJECT_REFS[name] === ref,
);
if (!environment) refuse(`${envFile}'s NEXT_PUBLIC_SUPABASE_URL is neither Lane Staging's nor production's project.`);
if (!key) refuse(`${envFile} has no SUPABASE_SECRET_KEY.`);
// A forced date is for the staging test (a closing can't be back-dated on GitHub). Production keeps the real clock.
if (asOf !== undefined && environment !== "staging") refuse("--as-of is for Lane Staging only.");

const run = promisify(execFile);
const gh = async (ghArgs: string[]) => {
  try {
    return (await run("gh", ghArgs, { maxBuffer: 256 * 1024 * 1024 })).stdout;
  } catch (error) {
    const said = (error as { stderr?: string }).stderr?.trim();
    throw new Error(said || (error as Error).message);
  }
};
const storage = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } }).storage.from(
  BUCKET,
) as unknown as StorageApi;

const name = environment === "staging" ? "Lane Staging" : "Lane production";
const options = {
  repo: ghReportsRepo(gh),
  storage: storageReportFiles(storage, `${BUCKET} in ${name} (${ref})`),
  now: asOf ? new Date(`${asOf}T12:00:00Z`) : new Date(),
  staging: environment === "staging",
  email,
  print: (line: string) => console.log(line),
};

if (asOf) console.log(`As of ${asOf}, not today: the ages below are counted from then.`);
try {
  // The real run lists first, as the dry run does, and goes on only once Nikhil types the environment's name.
  const listed = await deleteBugReports({ ...options, delete: false });
  if (!really) process.exit(listed.ok ? 0 : 1);
  if (!process.stdin.isTTY) refuse("--delete asks before it deletes, so it needs a terminal.");
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const typed = await prompt.question(`Type ${environment} to delete the reports and folders above for good: `);
  prompt.close();
  if (typed.trim() !== environment) {
    console.log("Nothing was deleted.");
    process.exit(2);
  }
  const done = await deleteBugReports({ ...options, delete: true });
  process.exit(done.ok ? 0 : 1);
} catch (error) {
  console.error(`Stopped: ${(error as Error).message}`);
  process.exit(1);
}
