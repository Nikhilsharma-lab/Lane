// A demo workspace with believable data, so nobody has to type "test request" again. It makes "Copperline", a
// made-up B2B SaaS company for finance teams: eight made-up people in all three roles, four Projects, a Metrics
// library, labels, and 25 Requests across Open, In progress, Done, Measuring and Closed, each with a Goal or a
// reason it has none, with comments (the Viewers' too), PRD links, a follow-up, releases and closing results.
//
//   pnpm seed:demo local     this checkout's local lane_test_* database (DATABASE_URL)
//   pnpm seed:demo staging   Lane Staging, from the main checkout's .env.staging.local
//
// It refuses production, and refuses to run twice. To start over, delete the workspace first with
// docs/operations/account-deletion/delete-a-workspace.md: its released and Closed Requests refuse an ordinary delete.
// Everything is written in one transaction (demo-write.ts): a failure leaves nothing behind.
//
// The made-up people sign in with one password, printed at the end (or LANE_DEMO_PASSWORD). Their addresses are
// on the reserved .example domain, so nothing can reach them, and their Inbox delivery is Off.

import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import postgres from "postgres";
import { emailOf, PEOPLE, type Person } from "./demo-cast";
import { Refusal, refuse, REQUESTS, seed, WORKSPACE } from "./demo-write";

const STAGING_REF = "jznepeqghjixcrpuddym";
const PRODUCTION_REF = "tcfwabpoiydvfqxhtkur";

// ---------------------------------------------------------------------------------------------------------------
// Where it writes

type Target = { name: string; url: string; ssl: false | "require" };

function target(which: string | undefined): Target {
  if (which === "local") {
    const url = process.env.DATABASE_URL ?? "";
    const parsed = safeUrl(url);
    if (!parsed || !["localhost", "127.0.0.1"].includes(parsed.hostname) || !/^\/lane_test_/.test(parsed.pathname))
      refuse("`local` writes only to a lane_test_* database on localhost. Set DATABASE_URL to one.");
    return { name: `local database ${parsed.pathname.slice(1)}`, url, ssl: false };
  }
  if (which === "staging") {
    // The main checkout holds .env.staging.local; a worktree finds it through git's shared directory.
    const common = execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], {
      encoding: "utf8",
    });
    const file = path.join(path.dirname(common.trim()), ".env.staging.local");
    let env: Record<string, string>;
    try {
      env = dotenv.parse(readFileSync(file));
    } catch {
      refuse(`There is no ${file}.`);
    }
    const url = (env.STAGING_DATABASE_URL || env.DATABASE_URL || "").replace(/^[\s"']+|[\s"']+$/g, "");
    const parsed = safeUrl(url);
    const names = parsed ? `${parsed.hostname} ${decodeURIComponent(parsed.username)}` : "";
    if (!parsed || !names.includes(STAGING_REF) || names.includes(PRODUCTION_REF))
      refuse(".env.staging.local has no Lane Staging database URL (STAGING_DATABASE_URL or DATABASE_URL).");
    return { name: "Lane Staging", url, ssl: "require" };
  }
  refuse("Say where: `pnpm seed:demo local` or `pnpm seed:demo staging`.");
}

function safeUrl(url: string) {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Running it

async function main() {
  const where = target(process.argv[2]);
  const password = process.env.LANE_DEMO_PASSWORD || `Copper-${randomBytes(9).toString("base64url")}`;
  if (password.length < 8) refuse("LANE_DEMO_PASSWORD needs at least 8 characters.");
  const sql = postgres(where.url, { ssl: where.ssl, max: 1, onnotice: () => {} });
  try {
    console.log(`[seed] Writing ${WORKSPACE.name} to ${where.name}…`);
    const { comments } = await sql.begin((tx) => seed(tx, password));
    const counts = REQUESTS.reduce<Record<string, number>>((all, r) => {
      const status = r.closure
        ? "Closed"
        : r.release
          ? "Measuring"
          : r.done
            ? "Done"
            : r.pickedUp
              ? "In progress"
              : "Open";
      all[status] = (all[status] ?? 0) + 1;
      return all;
    }, {});
    console.log(
      `[seed] Done: ${REQUESTS.length} Requests (${Object.entries(counts)
        .map(([s, n]) => `${n} ${s}`)
        .join(", ")}), ${comments} comments.`,
    );
    console.log(`\nSign in as any of these with the password  ${password}\n`);
    for (const key of Object.keys(PEOPLE) as Person[])
      console.log(`  ${PEOPLE[key].role.padEnd(7)} ${PEOPLE[key].name.padEnd(15)} ${emailOf(key)}`);
    console.log(`\nTo bring your own account in: sign in as ${emailOf("priya")}, then Settings → Members → Invite.`);
  } finally {
    await sql.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Refusal ? `[seed] ${error.message} Nothing was written.` : error);
  process.exitCode = 1;
});
