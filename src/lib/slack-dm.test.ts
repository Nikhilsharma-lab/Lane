/**
 * #627 seam 4 (spec #620, "Slack (real time)"): people who chose Slack DM get every due item as its own DM, by the
 * same rules as email. An action's items go right after it (`deliverRequestDms`, which `deliverAfterResponse` runs);
 * Record the release and Result due go from the digest job's run. What Slack can't deliver joins the email digest,
 * waiting from the item's own time, and never goes both ways. The real test database with member rows in all four
 * roles, both messengers swapped for recording stand-ins, and a controlled `now`; nothing touches the network or Slack.
 */
import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { APP, JOINED, T0, address, digestWorkspace, minutes } from "@/test/digest-fixtures";
import { createInMemoryEmailPause } from "./email-pause";
import { slackDelivery, type SlackDelivery } from "./feature-switches";
import { mentionToken } from "./comment-mentions";
import { recordingMessenger, type Messenger, type OutgoingMessage } from "./messenger";

vi.mock("./session", () => ({ readSession: vi.fn(async () => null) }));

const { ORG, ADMIN, MEMBER, VIEWER, GUEST, SAM, connection, request, code, item, commented, review, prefer, to } =
  digestWorkspace("slack_dm");

const TOKEN = "xoxb-7777-8888-slackdmtoken";
const SLACK_ON = slackDelivery({
  LANE_SLACK_DELIVERY: "1",
  SLACK_CLIENT_ID: "1.2",
  SLACK_CLIENT_SECRET: "s",
  LANE_SLACK_TOKEN_KEY: randomBytes(32).toString("base64"),
});
const SLACK_OFF: SlackDelivery = { on: false, reason: "switched_off" };
const FOOTER = "To change what Lane sends you about Acme Design, open Settings, Notifications in Lane.";

async function connectSlack() {
  const { saveSlackConnection } = await import("./slack-connection");
  if (!SLACK_ON.on) throw Error("switch");
  await saveSlackConnection(
    { orgId: ORG, userId: ADMIN },
    { token: TOKEN, teamId: "T1", teamName: "Acme" },
    { tokenKey: SLACK_ON.tokenKey },
  );
}

beforeEach(async () => {
  await connection`delete from slack_connections where org_id = ${ORG}`;
  await connection`delete from comments where request_id in (select id from requests where org_id = ${ORG})`;
});

/** One run's stand-ins: Email, and the Slack DM messenger with the tokens it was opened with. */
function standIns(slackDm: Messenger = recordingMessenger()) {
  const email = recordingMessenger();
  const tokens: string[] = [];
  const slack = slackDm as Messenger & { messages?: OutgoingMessage[] };
  return {
    email: email.messages,
    slack: () => slack.messages ?? [],
    tokens,
    run: (now: Date, switched: SlackDelivery = SLACK_ON) => ({
      now,
      appUrl: APP,
      cutoff: JOINED,
      emailPause: createInMemoryEmailPause(),
      messenger: email,
      slack: switched,
      slackMessenger: (token: string) => {
        tokens.push(token);
        return slackDm;
      },
    }),
  };
}
type StandIns = ReturnType<typeof standIns>;

const delivery = () => import("./inbox-delivery");
/** The DMs an action on these Requests sends right after it. */
const afterAction = async (s: StandIns, requestIds: string[], now = T0, switched?: SlackDelivery) =>
  (await delivery()).deliverRequestDms({ orgId: ORG, requestIds }, s.run(now, switched));
/** The digest job's run over the workspace. */
const digests = async (s: StandIns, now: Date, switched?: SlackDelivery) =>
  (await delivery()).deliverDigests(ORG, s.run(now, switched));
const slackTo = (s: StandIns, userId: string) => to(s.slack(), userId);
const onSlack = (userId: string, allActivity = false) =>
  prefer(userId, { channel: "slack", allActivity, activitySince: JOINED });
const quietly = async <T>(work: () => Promise<T>) => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    return await work();
  } finally {
    error.mockRestore();
  }
};
/** Slack can't find anyone by their Lane email. */
const notInSlack = (): Messenger => ({
  outcome: "sent",
  send: async () => ({ ok: false, reason: "slack_users_not_found", useEmail: true }),
});

describe("each item as its own DM right after the action", () => {
  it("sends an Admin a mention, a review ask and, with All activity on, a comment as one DM each at once, and nothing by email", async () => {
    await connectSlack();
    await onSlack(ADMIN, true);
    const mention = await request("Search filters keep resetting");
    await commented(ADMIN, "mentioned", mention, T0, `${mentionToken(ADMIN)} can you look?`);
    const asked = await request("Checkout drop-off", MEMBER, { reviewers: [review(ADMIN)] });
    await item(ADMIN, "review_requested", asked, T0, MEMBER);
    const comment = await request("Dark mode");
    await commented(ADMIN, "comment_added", comment, T0, "Shipping this week");

    const s = standIns();
    expect(await afterAction(s, [mention, asked, comment])).toMatchObject({ sent: 3, failed: 0 });
    expect(s.tokens).toEqual([TOKEN]);
    expect(
      slackTo(s, ADMIN)
        .map((dm) => dm.text.split("\n")[0])
        .sort(),
    ).toEqual(
      [
        `Sam Lee mentioned you: LAN-${await code(mention)} · Search filters keep resetting`,
        `Waiting for your review: LAN-${await code(asked)} · Checkout drop-off`,
        `Sam Lee commented: LAN-${await code(comment)} · Dark mode`,
      ].sort(),
    );
    expect(s.email).toEqual([]);

    const later = standIns();
    await afterAction(later, [mention, asked, comment], minutes(60));
    await digests(later, minutes(60));
    expect([...later.slack(), ...later.email]).toEqual([]);
  });

  it("sends a Member with All activity off the mention but not the comment, by neither channel", async () => {
    await connectSlack();
    await onSlack(MEMBER);
    const id = await request("Quiet comments");
    await commented(MEMBER, "comment_added", id, T0, "Plain comment");
    const s = standIns();
    expect(await afterAction(s, [id])).toMatchObject({ sent: 0 });
    await digests(s, minutes(60));
    expect([...s.slack(), ...to(s.email, MEMBER)]).toEqual([]);

    await commented(MEMBER, "mentioned", id, minutes(61), `${mentionToken(MEMBER)} over to you`);
    await afterAction(s, [id], minutes(61));
    expect(slackTo(s, MEMBER).map((dm) => dm.text.split("\n")[0])).toEqual([
      `Sam Lee mentioned you: LAN-${await code(id)} · Quiet comments`,
    ]);
  });

  it("gives a Viewer and a Guest their mentions by DM, the Guest only on their own submission", async () => {
    await connectSlack();
    await onSlack(VIEWER);
    await onSlack(GUEST);
    const own = await request("Guest's own", GUEST);
    const theirs = await request("Someone else's", MEMBER);
    await commented([VIEWER, GUEST], "mentioned", own, T0, "Both of you");
    await commented(GUEST, "mentioned", theirs, minutes(1), "Not yours");
    const s = standIns();
    await afterAction(s, [own, theirs], minutes(1));
    expect(slackTo(s, VIEWER)).toHaveLength(1);
    expect(slackTo(s, GUEST).map((dm) => dm.text.split("\n")[0])).toEqual([
      `Sam Lee mentioned you: LAN-${await code(own)} · Guest's own`,
    ]);
  });

  it("sends Off nothing, by DM or email", async () => {
    await connectSlack();
    await prefer(ADMIN, { channel: "off", allActivity: true, activitySince: JOINED });
    const id = await request("Off please", MEMBER, { reviewers: [review(ADMIN)] });
    await item(ADMIN, "review_requested", id, T0, MEMBER);
    await commented(ADMIN, "mentioned", id, T0, "Still off");
    const s = standIns();
    await afterAction(s, [id]);
    await digests(s, minutes(60));
    expect([...s.slack(), ...to(s.email, ADMIN)]).toEqual([]);
  });

  it("sends nothing to Slack, and reads no token, while LANE_SLACK_DELIVERY is off: the digest emails it", async () => {
    await connectSlack();
    await onSlack(ADMIN, true);
    const id = await request("Switched off");
    await commented(ADMIN, "mentioned", id, T0, "Hello");
    const s = standIns();
    expect(await afterAction(s, [id], T0, SLACK_OFF)).toMatchObject({ sent: 0 });
    await digests(s, minutes(5), SLACK_OFF);
    expect(s.slack()).toEqual([]);
    expect(s.tokens).toEqual([]);
    expect(to(s.email, ADMIN)).toHaveLength(1);
  });
});

describe("Record the release and Result due", () => {
  it("go by DM from the digest run, not after an action on the Request", async () => {
    await connectSlack();
    await onSlack(MEMBER, true);
    const [{ id }] =
      await connection`insert into requests(org_id,title,description,created_by,status,done_at,created_at)
      values (${ORG},'Shipped work','Fixture',${MEMBER},'done',${new Date(T0.getTime() - 3 * 86_400_000)},${JOINED}) returning id`;
    await commented(MEMBER, "comment_added", id, T0, "Live yet?");
    const s = standIns();
    await afterAction(s, [id]);
    expect(slackTo(s, MEMBER).map((dm) => dm.text.split("\n")[0])).toEqual([
      `Sam Lee commented: LAN-${await code(id)} · Shipped work`,
    ]);
    await digests(s, T0);
    await digests(s, minutes(1));
    expect(slackTo(s, MEMBER).map((dm) => dm.text.split("\n")[0])).toEqual([
      `Sam Lee commented: LAN-${await code(id)} · Shipped work`,
      `Record the release: LAN-${await code(id)} · Shipped work`,
    ]);
    expect(to(s.email, MEMBER)).toEqual([]);
  });
});

// One cut-off for both channels (Nikhil, 2026-12-15): nothing that became an item before it leaves Lane by Slack DM.
describe("the cut-off", () => {
  /** A Slack DM messenger that really sends, as the connected workspace's own does. */
  const slackSender = () => {
    const messages: OutgoingMessage[] = [];
    const sender: Messenger & { messages: OutgoingMessage[] } = {
      outcome: "sent",
      messages,
      async send(message) {
        messages.push(message);
        return { ok: true };
      },
    };
    return sender;
  };

  it("never DMs an item from before it, right after an action or from the digest run", async () => {
    await connectSlack();
    await onSlack(ADMIN, true);
    const id = await request("Search filters keep resetting");
    await commented(ADMIN, "mentioned", id, T0, "Before the cut-off");
    await commented(ADMIN, "comment_added", id, minutes(2), "After the cut-off");
    const s = standIns();
    const at = (now: Date) => ({ ...s.run(now), cutoff: minutes(1) });
    await (await delivery()).deliverRequestDms({ orgId: ORG, requestIds: [id] }, at(minutes(3)));
    await (await delivery()).deliverDigests(ORG, at(minutes(60)));
    expect(slackTo(s, ADMIN).map((dm) => dm.text.split("\n")[2])).toEqual(["After the cut-off"]);
    expect(s.email).toEqual([]);
  });

  it("sends no DM, and nothing by email instead, while it is missing or not a time", async () => {
    await connectSlack();
    await onSlack(ADMIN, true);
    const id = await request("Search filters keep resetting");
    await commented(ADMIN, "mentioned", id, T0, "Can you look?");
    const slackDm = slackSender();
    const s = standIns(slackDm);
    vi.stubEnv("LANE_NOTIFICATIONS_CUTOFF", "next Monday");
    const unset = { ...s.run(minutes(10)), cutoff: undefined };
    const reports = await quietly(async () => [
      await (await delivery()).deliverRequestDms({ orgId: ORG, requestIds: [id] }, unset),
      await (await delivery()).deliverDigests(ORG, unset),
    ]);
    expect(reports).toEqual([
      { sent: 0, skipped: 0, failed: 1 },
      { sent: 0, skipped: 0, failed: 1 },
    ]);
    expect(slackDm.messages).toEqual([]);
    expect(s.email).toEqual([]);
    vi.stubEnv("LANE_NOTIFICATIONS_CUTOFF", JOINED.toISOString());
    await (await delivery()).deliverRequestDms({ orgId: ORG, requestIds: [id] }, { ...unset, now: minutes(11) });
    expect(to(slackDm.messages, ADMIN)).toHaveLength(1);
  });
});

describe("falling back to the email digest", () => {
  it("emails an item Slack can't find them for exactly once, waiting from the item's own time, and never DMs it", async () => {
    await connectSlack();
    await onSlack(ADMIN, true);
    const id = await request("Not in Slack");
    await commented(ADMIN, "comment_added", id, T0, "Can you see this?");
    const s = standIns(notInSlack());
    expect(await quietly(() => afterAction(s, [id]))).toMatchObject({ sent: 0, failed: 0 });
    expect(s.email).toEqual([]);
    await quietly(() => digests(s, minutes(29)));
    expect(to(s.email, ADMIN)).toEqual([]);
    await quietly(() => digests(s, minutes(30)));
    await quietly(() => digests(s, minutes(60)));
    const emailed = to(s.email, ADMIN);
    expect(emailed.map((m) => m.subject)).toEqual(["New comment on a Request in Lane"]);
    expect(emailed[0].text).toContain(`Sam Lee commented\nLAN-${await code(id)} · Not in Slack`);
    expect(await connection`select channel from delivery_log where request_id = ${id}`).toEqual([{ channel: "email" }]);
    const back = standIns();
    await afterAction(back, [id], minutes(61));
    await digests(back, minutes(61));
    expect(back.slack()).toEqual([]);
  });

  it("emails a mention once Slack is disconnected, in the next digest", async () => {
    await onSlack(MEMBER);
    const id = await request("Disconnected");
    await commented(MEMBER, "mentioned", id, T0, "Over to you");
    const s = standIns();
    await afterAction(s, [id]);
    await digests(s, minutes(5));
    await digests(s, minutes(10));
    expect(s.slack()).toEqual([]);
    const emailed = to(s.email, MEMBER);
    expect(emailed.map((m) => m.subject)).toEqual(["You were mentioned in Lane"]);
    expect(emailed[0].text).toContain(`Sam Lee mentioned you\nLAN-${await code(id)} · Disconnected`);
  });
});

describe("what each DM says", () => {
  /** The one DM `userId` gets right after `kind` happens on a new Request, made by SAM unless `actor` says. */
  async function dmOf(userId: string, kind: string, detail: string | null = null, actor = SAM) {
    await connectSlack();
    await onSlack(userId, true);
    const id = await request("Search filters keep resetting");
    await item(userId, kind, id, T0, actor, detail);
    const s = standIns();
    await afterAction(s, [id]);
    const dms = slackTo(s, userId);
    expect(dms).toHaveLength(1);
    return {
      text: dms[0].text,
      line: `LAN-${await code(id)} · Search filters keep resetting`,
      link: `${APP}/requests/${id}`,
    };
  }

  it.each([
    ["comment_added", null, "Sam Lee commented"],
    ["request_picked_up", null, "Sam Lee picked it up"],
    ["request_done", null, "Sam Lee marked it Done"],
    ["release_recorded", null, "Sam Lee recorded the release"],
    ["request_closed", "measured", "Sam Lee closed it"],
    ["request_closed", "without_result", "Sam Lee closed it without a result"],
    ["review_looks_good", null, "Sam Lee said it looks good"],
    ["handed_over", null, "Sam Lee handed this Request to you"],
    ["taken_on", null, "Sam Lee took it on"],
    ["guest_submitted", null, "A Guest submitted a Request"],
  ])("%s (%s) reads exactly: what happened, the Request, its link and the footer", async (kind, detail, event) => {
    const { text, line, link } = await dmOf(ADMIN, kind, detail);
    expect(text).toBe([`${event}: ${line}`, "", `Open the Request: ${link}`, "", FOOTER].join("\n"));
  });

  it("a Concern to whoever asked carries its reason", async () => {
    const { text, line, link } = await dmOf(ADMIN, "review_concern", "The copy promises a date we can't meet");
    expect(text).toBe(
      [
        `Sam Lee raised a concern: ${line}`,
        "",
        "Concern: The copy promises a date we can't meet",
        "",
        `Open the Request: ${link}`,
        "",
        FOOTER,
      ].join("\n"),
    );
  });

  it("a mention carries the comment with names for tokens, people's words escaped for Slack and cut at 280 characters", async () => {
    await connectSlack();
    await onSlack(MEMBER);
    const id = await request("Search <b>filters</b> & sorting");
    const long = `${mentionToken(MEMBER)} see <https://evil.example|this> & <!channel> ${"x".repeat(300)}`;
    await commented(MEMBER, "mentioned", id, T0, long);
    const s = standIns();
    await afterAction(s, [id]);
    const [dm] = slackTo(s, MEMBER);
    const said = `@Mira Member see <https://evil.example|this> & <!channel> ${"x".repeat(300)}`;
    const cut = `${said.slice(0, 279)}…`;
    const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    expect(dm.text).toBe(
      [
        escape(`Sam Lee mentioned you: LAN-${await code(id)} · Search <b>filters</b> & sorting`),
        "",
        escape(cut),
        "",
        `Open the Request: ${APP}/requests/${id}`,
        "",
        FOOTER,
      ].join("\n"),
    );
    expect(dm.text).not.toContain("<");
    expect(dm).toMatchObject({ channel: "slack", to: address(MEMBER) });
  });
});
