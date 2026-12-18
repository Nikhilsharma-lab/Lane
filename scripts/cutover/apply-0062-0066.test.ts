// #630: 0062–0064 through the kit, then 0065 (#661) and 0066 (#668), run as the runbook runs it (state, export,
// rehearse, then apply once per migration), against a scratch database at 0061 that holds the Requests 0062 backfills
// and the Where choices 0064 carries over (#621's and #624's own fixtures). Their Guest rows fail a rehearsal at 0066,
// so they are deleted before the export, as the Guest delete script deletes them. Each run applies one migration, after
// its pre-check: 0062 adds the subscriber list and subscribes the people its schema test expects, 0063 adds Inbox kinds
// and changes no rows, 0064 keeps every saved Where and gives each row its channel to return to, 0065 changes no rows,
// and 0066 fails while a Guest row made since the export is left, then drops the Guest-only schema and keeps every row.
// At 0066 apply has nothing to do.
import { readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { deleteGuestRows, localServerUrl, MADE_UP_PASSWORD, makeScratch, type Scratch } from "./test-kit";
import { rowCounts, schema, tableDigests } from "./test-kit-catalog";
import { MADE_UP_PASSPHRASE, makeGnupg, sha256, type Gnupg } from "./test-kit-exports";
import { makeWorkingFolder, runKit, stepLog, type KitRun } from "./test-kit-run";
import { missingAfter, missingOf } from "./test-kit-migrations";

const MIGRATIONS = path.resolve(__dirname, "../../src/db/migrations");
const SHA = {
  "0062": sha256(readFileSync(path.join(MIGRATIONS, "0062_request_subscriptions.sql"))),
  "0063": sha256(readFileSync(path.join(MIGRATIONS, "0063_new_inbox_kinds.sql"))),
  "0064": sha256(readFileSync(path.join(MIGRATIONS, "0064_notification_settings.sql"))),
  "0065": sha256(readFileSync(path.join(MIGRATIONS, "0065_viewers_subscribed.sql"))),
  "0066": sha256(readFileSync(path.join(MIGRATIONS, "0066_drop_guest_schema.sql"))),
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

describe("0062–0066 on a database at 0061 whose export was rehearsed", () => {
  let scratch: Scratch;
  beforeAll(async () => {
    scratch = await makeScratch({ stopBefore: "0062" });
    for (const file of BEFORE_0062) await scratch.sql.unsafe(readFileSync(path.join(FIXTURES, file), "utf8"));
  }, 60_000);
  afterAll(async () => scratch?.drop());

  it("state reports 0062–0066 missing; a rehearsal fails at 0066 while the export holds Guest rows; once they are deleted, rehearse brings the copy to 0066 and logs each file's SHA256", async () => {
    const state = await kit(scratch).state();
    expect(state.stdout).toMatch(/^Latest migration: 0061$/m);
    expect(missingOf(state.stdout)).toBe(missingAfter("0061"));
    // SIGNS may know migrations after 0066, which the kit lists after these five.
    expect(missingAfter("0061")).toMatch(/^0062, 0063, 0064, 0065, 0066\b/);

    expect((await kit(scratch).export()).code).toBe(0);
    const withGuests = await kit(scratch).rehearse();

    expect(withGuests.code).toBe(1);
    expect(withGuests.stdout).toMatch(/Apply 0065 to the copy: ok\n/);
    expect(withGuests.stderr).toMatch(
      /FAILED: 0066 stopped at its first error and was rolled back, so the database is as it was\. [^]*0066 refuses while Guest rows are left: 4 Guest submission\(s\), 1 Guest member\(s\), 0 Guest invitation\(s\)\./,
    );

    await deleteGuestRows(scratch.sql);
    expect((await kit(scratch).export()).code).toBe(0);
    const run = await kit(scratch).rehearse();

    expect(run.code).toBe(0);
    expect(run.stdout).toMatch(
      /The export already has 0061\.\nApply 0061 to the copy: ok\nApply 0062 to the copy: ok\nApply 0063 to the copy: ok\nApply 0064 to the copy: ok\nApply 0065 to the copy: ok\nApply 0066 to the copy: ok\n/,
    );
    expect(run.stdout).toMatch(/Rehearse: ok\. [^\n]*the copy reached 0066\./);
    expect(stepLog(dir, "rehearsal").at(-1)).toMatchObject({
      step: "rehearse",
      result: "ok",
      counts: { copyMigration: "0066", appliedToCopy: ["0062", "0063", "0064", "0065", "0066"] },
      sha256: SHA,
    });
    expectNoSecret(state, withGuests, run);
  }, 180_000);

  it("apply brings it to 0062, 0063, 0064, 0065 and 0066, one per run, each after its pre-check; a sixth run changes nothing", async () => {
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
    // Who 0062's schema test expects (src/db/request-subscriptions-schema.test.ts), but on the Guest submissions,
    // which went before the export, and nothing else changed.
    expect(await subscribers(scratch.sql)).toEqual([
      "621 subs_commenter:subscribed",
      "621 subs_creator:subscribed",
      "621 subs_picker:subscribed",
      "621 subs_reviewer:subscribed",
      "622 subs_new_requester:subscribed",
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
      "Apply: ok. rehearsal is at 0065. Next: apply rehearsal.",
    ]);
    expect(await tableDigests(scratch.sql)).toEqual(at0064);
    expect(stepLog(dir, "rehearsal").at(-1)).toMatchObject({
      step: "apply",
      result: "ok",
      export: name,
      counts: { migration: "0065" },
      sha256: { "0065": SHA["0065"] },
    });
    expect(await latest()).toBe("0065");

    // A Guest invited since the export stops 0066, which says so.
    await scratch.sql`insert into public.organizations (id, name, slug) values ('org_late_guest', 'Late Guest', 'late-guest')`;
    await scratch.sql`insert into public.invitation (id, organization_id, email, role, status, expires_at, inviter_id)
      values ('late_guest_invitation', 'org_late_guest', 'late@guest.test', 'guest', 'pending', now(), 'subs_creator')`;
    const beforeRefusal = {
      schema: await schema(scratch.sql, { constraints: true }),
      rows: await tableDigests(scratch.sql),
    };
    const refused = await kit(scratch).apply();

    expect(refused.code).toBe(1);
    expect(printed(refused)).toEqual([
      "0066 deletes no rows. Guest rows left, which stop it at anything but 0: 0 Guest submission(s), 0 Guest member(s), 1 Guest invitation(s).",
      "Once 0066 has run, a build before #664 can't run on the schema: roll the deployment back only to #664's build or later.",
      `Applying 0066 to rehearsal (rehearsed on ${name}).`,
    ]);
    expect(refused.stderr).toMatch(
      /FAILED: 0066 stopped at its first error and was rolled back, so the database is as it was\. [^]*0 Guest submission\(s\), 0 Guest member\(s\), 1 Guest invitation\(s\)\./,
    );
    expect({ schema: await schema(scratch.sql, { constraints: true }), rows: await tableDigests(scratch.sql) }).toEqual(
      beforeRefusal,
    );
    await scratch.sql`delete from public.organizations where id = 'org_late_guest'`;
    const beforeDrop = await tableDigests(scratch.sql);

    const run0066 = await kit(scratch).apply();

    expect(run0066.code).toBe(0);
    expect(printed(run0066)).toEqual([
      "0066 deletes no rows. Guest rows left, which stop it at anything but 0: 0 Guest submission(s), 0 Guest member(s), 0 Guest invitation(s).",
      "Once 0066 has run, a build before #664 can't run on the schema: roll the deployment back only to #664's build or later.",
      `Applying 0066 to rehearsal (rehearsed on ${name}).`,
      "Apply: ok. rehearsal is at 0066. Next: state rehearsal.",
    ]);
    expect(rowCounts(await tableDigests(scratch.sql))).toEqual(rowCounts(beforeDrop));
    expect(stepLog(dir, "rehearsal").at(-1)).toMatchObject({
      step: "apply",
      result: "ok",
      export: name,
      counts: { migration: "0066", guestSubmissions: 0, guestMembers: 0, guestInvitations: 0 },
      sha256: { "0066": SHA["0066"] },
    });
    // 0045's sign still holds once 0066 has dropped its column.
    const state = await kit(scratch).state();
    expect(state.stdout).toMatch(/^Latest migration: 0066$/m);
    expect(missingOf(state.stdout)).toBe(missingAfter("0066"));

    const after = { schema: await schema(scratch.sql, { constraints: true }), rows: await tableDigests(scratch.sql) };
    const rerun = await kit(scratch).apply();

    expect(rerun.code).toBe(0);
    expect(printed(rerun)).toEqual(["rehearsal is already at 0066. Nothing was changed."]);
    expect({ schema: await schema(scratch.sql, { constraints: true }), rows: await tableDigests(scratch.sql) }).toEqual(
      after,
    );
    expect(stepLog(dir, "rehearsal").at(-1)).toMatchObject({
      step: "apply",
      result: "ok",
      counts: { migration: "0066", alreadyAtLast: true },
      sha256: { "0066": SHA["0066"] },
    });
    expectNoSecret(run0062, run0063, run0064, run0065, refused, run0066, state, rerun);
  }, 300_000);
});
