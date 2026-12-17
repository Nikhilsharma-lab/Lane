/**
 * #627: what an action causes goes by Slack DM right after its response, to the people who chose Slack DM. A mention,
 * a review ask and (with All activity on) a comment or Looks good each send one DM; with All activity off, a comment
 * sends nothing. Real database and member rows, the real actions, `after` run by the test as the response would
 * finish, and Slack's Web API answered by a stand-in at the network edge, so nothing reaches a real Slack.
 */
import { randomBytes, randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { mentionToken } from "@/lib/comment-mentions";
import type { Session } from "@/lib/session";
import { addMembers } from "@/test/member-fixtures";
import { requireTestDatabase } from "@/test/test-database";

const ORG = "org_slack_dm_actions";
const [OWNER, MIRA, VIK, DEV] = ["sdm_owner", "sdm_mira", "sdm_vik", "sdm_dev"];
const NAMES: Record<string, string> = {
  [OWNER]: "Omar Owner",
  [MIRA]: "Mira Member",
  [VIK]: "Vik Viewer",
  [DEV]: "Dev Lee",
};
const TOKEN_KEY = randomBytes(32).toString("base64");

const session = vi.hoisted((): Session => ({ userId: "sdm_owner", orgId: "org_slack_dm_actions", role: "member" }));
/** Work `after()` scheduled during the action; the test runs it as the response would finish. */
const scheduled = vi.hoisted(() => [] as (() => Promise<unknown> | unknown)[]);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (work: () => unknown) => {
    scheduled.push(work);
  },
}));
vi.mock("@/lib/session", () => ({ readSession: async () => ({ ...session }) }));

const url = new URL(process.env.DATABASE_URL!);
requireTestDatabase(process.env.DATABASE_URL);
const connection = postgres(url.toString(), { max: 2, prepare: false, onnotice: () => {} });

/** The DMs Slack was asked to post, by the Lane email it was asked to find. */
let posted: { to: string; text: string }[] = [];
async function slackApi(input: string | URL | Request, init?: RequestInit) {
  const method = String(input).split("/").pop();
  const body = String(init?.body ?? "");
  if (method === "users.lookupByEmail")
    return Response.json({ ok: true, user: { id: `U:${new URLSearchParams(body).get("email")}` } });
  if (method === "chat.postMessage") {
    const { channel, text } = JSON.parse(body) as { channel: string; text: string };
    posted.push({ to: channel.slice(2), text });
    return Response.json({ ok: true });
  }
  return Response.json({ ok: false, error: "unknown_method" });
}

beforeAll(async () => {
  await connection`insert into organizations(id,name,slug) values (${ORG},'Acme Design','slack-dm-actions')`;
  for (const id of Object.keys(NAMES))
    await connection`insert into profiles(id,full_name,email) values (${id},${NAMES[id]},${id + "@example.test"})`;
  await addMembers(ORG, { [OWNER]: "member", [MIRA]: "member", [VIK]: "viewer", [DEV]: "member" });
  await connection`update member set created_at = '2026-01-01' where organization_id = ${ORG}`;
});
beforeEach(async () => {
  vi.stubEnv("BETTER_AUTH_SECRET", "made-up-slack-dm-actions-secret-of-32-characters");
  vi.stubEnv("LANE_SLACK_DELIVERY", "1");
  vi.stubEnv("SLACK_CLIENT_ID", "1.2");
  vi.stubEnv("SLACK_CLIENT_SECRET", "made-up");
  vi.stubEnv("LANE_SLACK_TOKEN_KEY", TOKEN_KEY);
  // Switched on as #628 does: with the cut-off, here long before these tests' items.
  vi.stubEnv("LANE_NOTIFICATIONS_CUTOFF", "2026-01-01T00:00:00Z");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://lane.example.test");
  vi.stubGlobal("fetch", vi.fn(slackApi));
  scheduled.length = 0;
  posted = [];
  const { saveSlackConnection } = await import("@/lib/slack-connection");
  await connection`delete from slack_connections where org_id = ${ORG}`;
  await saveSlackConnection(
    { orgId: ORG, userId: OWNER },
    { token: "xoxb-made-up", teamId: "T1", teamName: "Acme" },
    { tokenKey: Buffer.from(TOKEN_KEY, "base64") },
  );
  // Everyone chose Slack DM; Omar and Vik also chose All activity.
  for (const [userId, allActivity] of [
    [OWNER, true],
    [MIRA, null],
    [VIK, true],
  ] as const)
    await connection`insert into delivery_preferences(org_id,user_id,channel,all_activity,all_activity_on_since)
      values (${ORG},${userId},'slack',${allActivity},'2026-01-01')
      on conflict (org_id,user_id) do update set channel = 'slack', all_activity = excluded.all_activity`;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
afterAll(async () => {
  await connection`delete from organizations where id = ${ORG}`;
  await connection`delete from profiles where id in ${connection(Object.keys(NAMES))}`;
  await connection.end();
});

const as = (userId: string, role: Session["role"] = "member") => {
  session.userId = userId;
  session.role = role;
};
/** The response finishes. */
const respond = async () => {
  for (const work of scheduled.splice(0)) await work();
};
/** Who got a DM, and its first line. */
const dms = () => posted.splice(0).map((dm) => [dm.to.split("@")[0], dm.text.split("\n")[0]]);
async function filed(title: string) {
  const [row] =
    await connection`insert into requests(org_id,title,description,created_by) values (${ORG},${title},'Fixture',${OWNER}) returning id, request_number`;
  return { id: row.id as string, line: `LAN-${row.request_number} · ${title}` };
}
async function comment(requestId: string, userId: string, body: string) {
  const { addComment } = await import("./actions");
  as(userId);
  const form = new FormData();
  form.set("body", body);
  return addComment(requestId, form, { orgId: ORG });
}
const context = async (requestId: string) => ({
  orgId: ORG,
  requestId,
  expectedRevision: (await connection`select agreement_revision from requests where id=${requestId}`)[0]
    .agreement_revision as number,
  operationId: randomUUID(),
});

it("a mention, and a comment for people with All activity on, each go as one DM right after the comment", async () => {
  const { setRequestSubscription } = await import("./subscription-actions");
  const request = await filed("Search filters keep resetting");
  as(VIK, "viewer");
  expect(await setRequestSubscription(request.id, true, { orgId: ORG })).toMatchObject({ success: true });
  as(MIRA);
  await setRequestSubscription(request.id, true, { orgId: ORG });

  expect(await comment(request.id, DEV, `${mentionToken(MIRA)} can you look?`)).toMatchObject({ success: true });
  expect(posted).toEqual([]);
  await respond();
  expect(dms().sort()).toEqual(
    [
      [MIRA, `Dev Lee mentioned you: ${request.line}`],
      [OWNER, `Dev Lee commented: ${request.line}`],
      [VIK, `Dev Lee commented: ${request.line}`],
    ].sort(),
  );

  // Mira has All activity off: a plain comment sends her nothing.
  await comment(request.id, DEV, "Shipping this week");
  await respond();
  expect(dms().sort()).toEqual(
    [
      [OWNER, `Dev Lee commented: ${request.line}`],
      [VIK, `Dev Lee commented: ${request.line}`],
    ].sort(),
  );
});

// The comment's items link to it (#626), so each DM carries its own comment's words.
it("carries each comment's own text in its DM", async () => {
  const request = await filed("Dark mode");
  await comment(request.id, DEV, "First thought");
  await comment(request.id, DEV, `Second thought, ${mentionToken(MIRA)}`);
  await respond();
  const texts = posted.splice(0).map((dm) => [dm.to.split("@")[0], dm.text.split("\n")[2]]);
  expect(texts.sort()).toEqual(
    [
      [OWNER, "First thought"],
      [OWNER, "Second thought, @Mira Member"],
      [MIRA, "Second thought, @Mira Member"],
    ].sort(),
  );
});

it("a review ask goes to the Reviewer, and their Looks good to the Requester with All activity on, one DM each", async () => {
  const { addReviewers, answerReview } = await import("./reviewer-actions");
  const request = await filed("Checkout drop-off");
  as(OWNER);
  expect(
    await addReviewers(await context(request.id), { nominees: [{ kind: "member", userId: MIRA }], note: "" }),
  ).toMatchObject({ success: true });
  await respond();
  expect(dms()).toEqual([[MIRA, `Waiting for your review: ${request.line}`]]);

  const [{ reviewers }] = await connection`select reviewers from request_agreements where request_id=${request.id}`;
  as(MIRA);
  expect(
    await answerReview(await context(request.id), {
      reviewerId: (reviewers as { id: string }[])[0].id,
      kind: "looks_good",
      reason: "",
    }),
  ).toMatchObject({ success: true });
  await respond();
  expect(dms()).toEqual([[OWNER, `Mira Member said it looks good: ${request.line}`]]);
});

it("sends nothing to Slack while LANE_SLACK_DELIVERY is off", async () => {
  vi.stubEnv("LANE_SLACK_DELIVERY", "0");
  const request = await filed("Switched off");
  await comment(request.id, DEV, `${mentionToken(MIRA)} hello`);
  await respond();
  expect(posted).toEqual([]);
  expect(fetch).not.toHaveBeenCalled();
});
