// #630: 0062–0064 through the kit, then 0065 (#661), run as the runbook runs it (state, export, rehearse, then apply
// once per migration), against a scratch database at 0061 that holds the Requests 0062 backfills and the Where choices
// 0064 carries over (#621's and #624's own fixtures). Each run applies one migration, after its pre-check: 0062 adds the
// subscriber list and subscribes exactly the people its schema test expects, 0063 adds Inbox kinds and changes no rows,
// 0064 keeps every saved Where and gives each row its channel to return to, and 0065 changes no rows. At 0065 apply
// has nothing to do.
import { readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { localServerUrl, MADE_UP_PASSWORD, makeScratch, type Scratch } from "./test-kit";
import { schema, tableDigests } from "./test-kit-catalog";
import { MADE_UP_PASSPHRASE, makeGnupg, sha256, type Gnupg } from "./test-kit-exports";
import { makeWorkingFolder, runKit, stepLog, type KitRun } from "./test-kit-run";
import { missingAfter, missingOf } from "./test-kit-migrations";

const MIGRATIONS = path.resolve(__dirname, "../../src/db/migrations");
const SHA = {
  "0062": sha256(readFileSync(path.join(MIGRATIONS, "0062_request_subscriptions.sql"))),
  "0063": sha256(readFileSync(path.join(MIGRATIONS, "0063_new_inbox_kinds.sql"))),
  "0064": sha256(readFileSync(path.join(MIGRATIONS, "0064_notification_settings.sql"))),
  "0065": sha256(readFileSync(path.join(MIGRATIONS, "0065_viewers_subscribed.sql"))),
};
const FIXTURES = path.resolve(__dirname, "../../src/test");
/** Five Requests with people already on them (#621), and an Email, a Slack and an Off Where (#624). */
const BEFORE_0062 = ["request-subscriptions-fixtures.sql", "notification-settings-fixtures.sql"];
const SUBSCRIPTIONS_ORG = "org_subscriptions_backfill";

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

/** Every public table's digest but the ones named. */
async function rowsBeside(sql: Scratch["sql"], ...tables: string[]): Promise<Record<string, string>> {
  return Object.fromEntries(Object.entries(await tableDigests(sql)).filter(([table]) => !tables.includes(table)));
}

/** The backfill workspace's subscribers, by Request ID's last digits, as `user:state`. */
async function subscribers(sql: Scratch["sql"]): Promise<string[]> {
  const rows = await sql<{ request: string; user_id: string; state: string }[]>`
    select right(request_id::text, 3) as request, user_id, state from public.request_subscriptions
    where org_id = ${SUBSCRIPTIONS_ORG} order by 1, 2`;
  return rows.map((row) => `${row.request} ${row.user_id}:${row.state}`);
}

describe("0062–0065 on a database at 0061 whose export was rehearsed", () => {
  let scratch: Scratch;
  beforeAll(async () => {
    scratch = await makeScratch({ stopBefore: "0062" });
    for (const file of BEFORE_0062) await scratch.sql.unsafe(readFileSync(path.join(FIXTURES, file), "utf8"));
  }, 60_000);
  afterAll(async () => scratch?.drop());

  it("state reports 0062–0065 missing; rehearse brings the copy to 0065 and logs each file's SHA256", async () => {
    const state = await kit(scratch).state();
    expect(state.stdout).toMatch(/^Latest migration: 0061$/m);
    expect(missingOf(state.stdout)).toBe(missingAfter("0061"));
    // SIGNS may know migrations after 0065, which the kit lists after these four.
    expect(missingAfter("0061")).toMatch(/^0062, 0063, 0064, 0065\b/);

    expect((await kit(scratch).export()).code).toBe(0);
    const run = await kit(scratch).rehearse();

    expect(run.code).toBe(0);
    expect(run.stdout).toMatch(
      /The export already has 0061\.\nApply 0061 to the copy: ok\nApply 0062 to the copy: ok\nApply 0063 to the copy: ok\nApply 0064 to the copy: ok\nApply 0065 to the copy: ok\n/,
    );
    expect(run.stdout).toMatch(/Rehearse: ok\. [^\n]*the copy reached 0065\./);
    expect(stepLog(dir, "rehearsal").at(-1)).toMatchObject({
      step: "rehearse",
      result: "ok",
      counts: { copyMigration: "0065", appliedToCopy: ["0062", "0063", "0064", "0065"] },
      sha256: SHA,
    });
    expectNoSecret(state, run);
  }, 120_000);

  it("apply brings it to 0062, 0063, 0064 and 0065, one per run, each after its pre-check; a fifth run changes nothing", async () => {
    const name = await exportAndRehearse(scratch);
    const rows = await tableDigests(scratch.sql);
    const [{ requests }] = await scratch.sql<
      { requests: number }[]
    >`select count(*)::int as requests from public.requests`;
    const latest = async () => /^Latest migration: (\d{4})$/m.exec((await kit(scratch).state()).stdout)?.[1];

    const run0062 = await kit(scratch).apply();

    expect(run0062.code).toBe(0);
    expect(printed(run0062)).toEqual([
      `0062 subscribes, once, the people already on each of ${requests} Request(s): the Requester, a Guest submitter, whoever picked it up, member Reviewers and commenters.`,
      `Applying 0062 to rehearsal (rehearsed on ${name}).`,
      "Apply: ok. rehearsal is at 0062. Next: apply rehearsal.",
    ]);
    // Who 0062's schema test expects (src/db/request-subscriptions-schema.test.ts), and nothing else changed.
    expect(await subscribers(scratch.sql)).toEqual([
      "621 subs_commenter:subscribed",
      "621 subs_creator:subscribed",
      "621 subs_picker:subscribed",
      "621 subs_reviewer:subscribed",
      "622 subs_new_requester:subscribed",
      "623 subs_guest:subscribed",
      "623 subs_taker:subscribed",
      "624 subs_guest:subscribed",
      "625 subs_creator:subscribed",
      "625 subs_reviewer:subscribed",
    ]);
    expect(await rowsBeside(scratch.sql, "request_subscriptions")).toEqual(rows);
    expect(stepLog(dir, "rehearsal").at(-1)).toMatchObject({
      step: "apply",
      result: "ok",
      export: name,
      counts: { migration: "0062", requests },
      sha256: { "0062": SHA["0062"] },
    });
    expect(await latest()).toBe("0062");
    const at0062 = await tableDigests(scratch.sql);

    const run0063 = await kit(scratch).apply();

    expect(run0063.code).toBe(0);
    expect(printed(run0063)).toEqual([
      `Applying 0063 to rehearsal (rehearsed on ${name}).`,
      "Apply: ok. rehearsal is at 0063. Next: apply rehearsal.",
    ]);
    expect(await tableDigests(scratch.sql)).toEqual(at0062);
    expect(stepLog(dir, "rehearsal").at(-1)).toMatchObject({
      step: "apply",
      result: "ok",
      counts: { migration: "0063" },
      sha256: { "0063": SHA["0063"] },
    });
    expect(await latest()).toBe("0063");

    const channels = await scratch.sql<{ channel: string; rows: number }[]>`
      select channel, count(*)::int as rows from public.delivery_preferences group by channel`;
    const saved = { email: 0, slack: 0, off: 0, ...Object.fromEntries(channels.map((row) => [row.channel, row.rows])) };
    expect(saved.slack).toBeGreaterThan(0);
    expect(saved.off).toBeGreaterThan(0);
    const run0064 = await kit(scratch).apply();

    expect(run0064.code).toBe(0);
    expect(printed(run0064)).toEqual([
      `0064 keeps each saved Where: ${saved.email} Email, ${saved.slack} Slack, ${saved.off} Off. Off now sends nothing, Result due included, and returns to Email when switched back on.`,
      `Applying 0064 to rehearsal (rehearsed on ${name}).`,
      "Apply: ok. rehearsal is at 0064. Next: apply rehearsal.",
    ]);
    const where = await scratch.sql<{ user_id: string; channel: string; return_channel: string }[]>`
      select user_id, channel, return_channel from public.delivery_preferences
      where org_id = 'org_notification_settings' order by user_id`;
    expect(where).toEqual([
      { user_id: "settings_emailer", channel: "email", return_channel: "email" },
      { user_id: "settings_off", channel: "off", return_channel: "email" },
      { user_id: "settings_slacker", channel: "slack", return_channel: "slack" },
    ]);
    expect(await rowsBeside(scratch.sql, "delivery_preferences")).toEqual(
      Object.fromEntries(Object.entries(at0062).filter(([table]) => table !== "delivery_preferences")),
    );
    expect(stepLog(dir, "rehearsal").at(-1)).toMatchObject({
      step: "apply",
      result: "ok",
      export: name,
      counts: { migration: "0064", deliveryPreferences: saved },
      sha256: { "0064": SHA["0064"] },
    });
    expect(await latest()).toBe("0064");
    const at0064 = await tableDigests(scratch.sql);

    const run0065 = await kit(scratch).apply();

    expect(run0065.code).toBe(0);
    expect(printed(run0065)).toEqual([
      `Applying 0065 to rehearsal (rehearsed on ${name}).`,
      "Apply: ok. rehearsal is at 0065. Next: state rehearsal.",
    ]);
    expect(await tableDigests(scratch.sql)).toEqual(at0064);
    expect(stepLog(dir, "rehearsal").at(-1)).toMatchObject({
      step: "apply",
      result: "ok",
      export: name,
      counts: { migration: "0065" },
      sha256: { "0065": SHA["0065"] },
    });
    const state = await kit(scratch).state();
    expect(state.stdout).toMatch(/^Latest migration: 0065$/m);
    expect(missingOf(state.stdout)).toBe(missingAfter("0065"));

    const after = { schema: await schema(scratch.sql, { constraints: true }), rows: await tableDigests(scratch.sql) };
    const rerun = await kit(scratch).apply();

    expect(rerun.code).toBe(0);
    expect(printed(rerun)).toEqual(["rehearsal is already at 0065. Nothing was changed."]);
    expect({ schema: await schema(scratch.sql, { constraints: true }), rows: await tableDigests(scratch.sql) }).toEqual(
      after,
    );
    expect(stepLog(dir, "rehearsal").at(-1)).toMatchObject({
      step: "apply",
      result: "ok",
      counts: { migration: "0065", alreadyAtLast: true },
      sha256: { "0065": SHA["0065"] },
    });
    expectNoSecret(run0062, run0063, run0064, run0065, state, rerun);
  }, 300_000);
});
