/**
 * #626 seam 4 (spec #620, "The email digest"): what may leave Lane: things for you against All activity, the since
 * times, Off, and each of the four roles. Delivery runs with the recording messenger, the in-memory email pause and a
 * controlled `now`, against the real test database with member rows in all four roles; nothing touches the network.
 */
import { describe, expect, it, vi } from "vitest";
import { addMembers } from "@/test/member-fixtures";
import { JOINED, T0, digestWorkspace, minutes } from "@/test/digest-fixtures";

vi.mock("./session", () => ({ readSession: vi.fn(async () => null) }));

const {
  ORG,
  ADMIN,
  MEMBER,
  VIEWER,
  GUEST,
  SAM,
  connection,
  request,
  code,
  item,
  commented,
  review,
  askedToReview,
  prefer,
  run,
  to,
} = digestWorkspace("leaves");

describe("what may leave Lane", () => {
  /** Every kind of item for `userId` on one Request, from T0 on, a minute apart. */
  async function everyKind(userId: string, from = 0) {
    const id = await request("Every kind");
    const kinds = [
      "comment_added",
      "request_picked_up",
      "request_done",
      "release_recorded",
      "request_closed",
      "review_looks_good",
      "handed_over",
      "taken_on",
      "guest_submitted",
      "invite_accepted",
      "mentioned",
    ];
    for (const [n, kind] of kinds.entries())
      if (kind === "invite_accepted")
        await connection`insert into notifications(user_id,org_id,type,actor_id,created_at) values (${userId},${ORG},'invite_accepted',${SAM},${minutes(from + n)})`;
      else await item(userId, kind, id, minutes(from + n));
    return id;
  }
  const events = (text: string) =>
    text.split("\n").filter((line) => line.startsWith("Sam Lee") || line.startsWith("A Guest"));

  it("sends things for you only by default: Needs you and mentions", async () => {
    await everyKind(MEMBER);
    await askedToReview(MEMBER, T0);
    const [digest] = to((await run(minutes(60))).messages, MEMBER);
    expect(events(digest.text)).toEqual(["Sam Lee mentioned you"]);
    expect(digest.text).toContain("Waiting for your review");
  });

  it("adds the activity kinds made after All activity went on, nothing earlier, and never invite accepted", async () => {
    await everyKind(MEMBER);
    await prefer(MEMBER, { allActivity: true, activitySince: minutes(30) });
    await everyKind(MEMBER, 30);
    const [digest] = to((await run(minutes(90))).messages, MEMBER);
    expect(events(digest.text).sort()).toEqual(
      [
        "A Guest submitted a Request",
        "Sam Lee closed it",
        "Sam Lee commented",
        "Sam Lee handed this Request to you",
        "Sam Lee marked it Done",
        "Sam Lee mentioned you",
        "Sam Lee mentioned you",
        "Sam Lee picked it up",
        "Sam Lee recorded the release",
        "Sam Lee said it looks good",
        "Sam Lee took it on",
      ].sort(),
    );
    expect(digest.text).not.toContain("accepted your invite");
  });

  it("sends nothing while Off, Result due included, and only later items once back on", async () => {
    const id = await request("Quiet please");
    await prefer(MEMBER, { channel: "off", allActivity: true, activitySince: JOINED });
    await commented(MEMBER, "mentioned", id, T0, "Before");
    await askedToReview(MEMBER, T0);
    expect(to((await run(minutes(60))).messages, MEMBER)).toEqual([]);

    await prefer(MEMBER, { channel: "email", allActivity: true, activitySince: JOINED, onSince: minutes(90) });
    expect(to((await run(minutes(120))).messages, MEMBER)).toEqual([]);
    await commented(MEMBER, "mentioned", id, minutes(100), "After");
    const [digest] = to((await run(minutes(120))).messages, MEMBER);
    expect(digest.text).toContain("After");
    expect(digest.text).not.toContain("Before");
    expect(digest.text).not.toContain("Waiting for your review");
  });

  it("sends Record the release on its own, 5 minutes after it begins, as the daily job did", async () => {
    const [{ id }] =
      await connection`insert into requests(org_id,title,description,created_by,status,done_at,created_at)
      values (${ORG},'Shipped work','Fixture',${MEMBER},'done',${new Date(T0.getTime() - 3 * 86_400_000)},${JOINED}) returning id`;
    expect(to((await run(minutes(4))).messages, MEMBER)).toEqual([]);
    const [digest, ...more] = to((await run(minutes(5))).messages, MEMBER);
    expect(more).toEqual([]);
    expect(digest.subject).toBe("A release is waiting to be recorded in Lane");
    expect(digest.text).toContain(
      `Still Done. Record the release once it is live\nLAN-${await code(id)} · Shipped work`,
    );
    expect(to((await run(minutes(60))).messages, MEMBER)).toEqual([]);
  });

  it("never asks a Viewer or a Guest to act, even on Requests they filed or were asked to review", async () => {
    await request("Viewer's ask", MEMBER, { reviewers: [review(VIEWER)] });
    await request("Guest's ask", GUEST, { reviewers: [review(GUEST)] });
    await connection`insert into requests(org_id,title,description,created_by,status,done_at,created_at)
      values (${ORG},'Viewer filed this','Fixture',${VIEWER},'done',${JOINED},${JOINED})`;
    const { messages } = await run(minutes(60));
    expect([...to(messages, VIEWER), ...to(messages, GUEST)]).toEqual([]);
  });

  it("gives a Viewer a mention", async () => {
    const id = await request("Search filters keep resetting");
    await commented(VIEWER, "mentioned", id, T0, "Viewer, have a look");
    const [digest, ...more] = to((await run(minutes(5))).messages, VIEWER);
    expect(more).toEqual([]);
    expect(digest.subject).toBe("You were mentioned in Lane");
    expect(digest.text).toContain(`Sam Lee mentioned you\nLAN-${await code(id)} · Search filters keep resetting`);
  });

  it("gives a Guest on the default taken on and Closed for their own submission, and nothing about anyone else's", async () => {
    const own = await request("Dark mode for the dashboard", GUEST);
    const theirs = await request("Someone else's Request", MEMBER);
    await item(GUEST, "taken_on", own, T0);
    await item(GUEST, "request_closed", own, minutes(1), SAM, "without_result");
    await item(GUEST, "comment_added", theirs, minutes(2));
    const [digest] = to((await run(minutes(31))).messages, GUEST);
    expect(events(digest.text)).toEqual(["Sam Lee closed it without a result", "Sam Lee took it on"]);
    expect(digest.text).not.toContain("Someone else's Request");
  });

  it("sends nothing to someone who left the workspace or holds a role Lane doesn't know", async () => {
    const id = await request("Search filters keep resetting");
    await commented([ADMIN, VIEWER], "mentioned", id, T0, "Both of you, have a look");
    await connection`delete from member where organization_id = ${ORG} and user_id = ${ADMIN}`;
    await addMembers(ORG, { [VIEWER]: "owner" });
    const { messages } = await run(minutes(10));
    expect([...to(messages, ADMIN), ...to(messages, VIEWER)]).toEqual([]);
  });
});
