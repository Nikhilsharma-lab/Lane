// #662 (spec #660, "The delete script"): the script refuses, before it connects to anything, an env file that doesn't
// name one Lane environment's project and database. Run with Node as Nikhil runs it, on made-up env files.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PROJECT_REFS } from "../cutover/environments.mts";

const SCRIPT = path.join(__dirname, "delete-guests.mts");
const STAGING_URL = `https://${PROJECT_REFS.staging}.supabase.co`;
const sessionUrl = (ref: string) =>
  `postgresql://postgres.${ref}:made-up@aws-0-eu-west-1.pooler.supabase.com:5432/postgres`;

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), "lane-guests-"));
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

function run(env: Record<string, string>, ...flags: string[]) {
  const file = path.join(folder, ".env.made-up");
  writeFileSync(
    file,
    Object.entries(env)
      .map(([name, value]) => `${name}=${value}\n`)
      .join(""),
  );
  const done = spawnSync(process.execPath, [SCRIPT, "--env", file, ...flags], {
    encoding: "utf8",
    env: { PATH: process.env.PATH, NODE_ENV: process.env.NODE_ENV },
    timeout: 20_000,
  });
  return { status: done.status, said: done.stderr };
}

describe("the env file", () => {
  it("is refused when its project is neither Lane Staging's nor production's", () => {
    const { status, said } = run({
      NEXT_PUBLIC_SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co",
      SUPABASE_SECRET_KEY: "sb_secret_made-up",
      DATABASE_URL: sessionUrl("abcdefghijklmnopqrst"),
    });

    expect(status).toBe(2);
    expect(said).toContain("is neither Lane Staging's nor production's project.");
  });

  it("is refused when its database is the other environment's", () => {
    const { status, said } = run({
      NEXT_PUBLIC_SUPABASE_URL: STAGING_URL,
      SUPABASE_SECRET_KEY: "sb_secret_made-up",
      STAGING_DATABASE_URL: sessionUrl(PROJECT_REFS.production),
    });

    expect(status).toBe(2);
    expect(said).toContain("That is Lane production's database");
  });

  it("is refused with --delete when there is no terminal to type the environment's name in", () => {
    const { status, said } = run(
      {
        NEXT_PUBLIC_SUPABASE_URL: STAGING_URL,
        SUPABASE_SECRET_KEY: "sb_secret_made-up",
        DATABASE_URL: sessionUrl(PROJECT_REFS.staging),
      },
      "--delete",
    );

    expect(status).toBe(2);
    expect(said).toContain("--delete asks before it deletes, so it needs a terminal.");
  });
});
