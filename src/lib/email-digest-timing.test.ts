/**
 * #626 seam 4 (spec #620, "The email digest"): when a digest goes (5 and 30 minutes, a Needs-you item shortening the
 * wait) and what it lists: read items left out, the 20-item cap, and never twice. Delivery runs with the recording
 * messenger, the in-memory email pause and a controlled `now`, against the real test database with member rows in all
 * three roles; nothing touches the network.
 */
import { describe, expect, it, vi } from "vitest";
import { APP, JOINED, T0, digestWorkspace, minutes } from "@/test/digest-fixtures";
import type { Messenger } from "./messenger";

vi.mock("./session", () => ({ readSession: vi.fn(async () => null) }));

const { MEMBER, connection, request, item, commented, askedToReview, prefer, run, to } = digestWorkspace("timing");

describe("when a digest goes", () => {
  it("sends a mention alone 5 minutes after it", async () => {
    const id = await request("Search filters keep resetting");
    await commented(MEMBER, "mentioned", id, T0, "Can you check this?");
    expect(to((await run(minutes(4))).messages, MEMBER)).toEqual([]);
    expect(to((await run(minutes(5))).messages, MEMBER)).toHaveLength(1);
  });

  it("sends other activity alone 30 minutes after it", async () => {
    await prefer(MEMBER, { allActivity: true, activitySince: JOINED });
    const id = await request("Checkout drop-off");
    await item(MEMBER, "request_picked_up", id, T0);
    expect(to((await run(minutes(29))).messages, MEMBER)).toEqual([]);
    expect(to((await run(minutes(30))).messages, MEMBER)).toHaveLength(1);
  });

  it("moves the send to 15 minutes when something that needs you arrives at 10", async () => {
    await prefer(MEMBER, { allActivity: true, activitySince: JOINED });
    const id = await request("Checkout drop-off");
    await item(MEMBER, "request_picked_up", id, T0);
    await askedToReview(MEMBER, minutes(10));
    expect(to((await run(minutes(14))).messages, MEMBER)).toEqual([]);
    const { messages } = await run(minutes(15));
    expect(to(messages, MEMBER)).toHaveLength(1);
    expect(to(messages, MEMBER)[0].text).toContain("Waiting for your review");
    expect(to(messages, MEMBER)[0].text).toContain("Sam Lee picked it up");
  });
});

describe("what a digest lists", () => {
  it("leaves out an item read before the send, and sends no email when nothing is left", async () => {
    await prefer(MEMBER, { allActivity: true, activitySince: JOINED });
    const id = await request("Checkout drop-off");
    const read = await item(MEMBER, "request_picked_up", id, T0);
    await item(MEMBER, "request_done", id, minutes(1));
    await connection`update notifications set read_at = ${minutes(2)} where id = ${read}`;
    const { messages } = await run(minutes(31));
    expect(to(messages, MEMBER)).toHaveLength(1);
    expect(to(messages, MEMBER)[0].text).not.toContain("picked it up");
    expect(to(messages, MEMBER)[0].text).toContain("marked it Done");

    const quiet = await item(MEMBER, "request_picked_up", id, minutes(40));
    await connection`update notifications set read_at = ${minutes(41)} where id = ${quiet}`;
    expect(to((await run(minutes(80))).messages, MEMBER)).toEqual([]);
  });

  it("lists 20 of 25, says how many more are in the Inbox, and never sends any of the 25 again", async () => {
    await prefer(MEMBER, { allActivity: true, activitySince: JOINED });
    const id = await request("Busy thread");
    for (let n = 0; n < 25; n++) await commented(MEMBER, "comment_added", id, minutes(n / 10), `Comment number ${n}`);
    const { messages } = await run(minutes(31));
    const [digest] = to(messages, MEMBER);
    expect(digest.text.match(/Sam Lee commented/g)).toHaveLength(20);
    expect(digest.text).toContain(`And 5 more in your Inbox: ${APP}/inbox`);
    // Newest first: the last comment leads, and the five oldest are the ones left out.
    expect(digest.text.indexOf("Comment number 24")).toBeLessThan(digest.text.indexOf("Comment number 23"));
    expect(digest.text).toContain("Comment number 5\n");
    expect(digest.text).not.toContain("Comment number 4\n");
    expect(to((await run(minutes(120))).messages, MEMBER)).toEqual([]);
  });

  it("never sends an item twice across repeated and overlapping runs", async () => {
    const id = await request("Search filters keep resetting");
    await commented(MEMBER, "mentioned", id, T0, "Can you check this?");
    const together = await Promise.all([run(minutes(6)), run(minutes(6)), run(minutes(6))]);
    const again = await run(minutes(7));
    expect([...together, again].flatMap((one) => to(one.messages, MEMBER))).toHaveLength(1);
  });

  it("retries a failed send on the next run", async () => {
    const id = await request("Search filters keep resetting");
    await commented(MEMBER, "mentioned", id, T0, "Can you check this?");
    const failing: Messenger = { outcome: "sent", send: async () => ({ ok: false, reason: "resend_unreachable" }) };
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect((await run(minutes(6), { messenger: failing })).report).toMatchObject({ sent: 0, failed: 1 });
    } finally {
      error.mockRestore();
    }
    expect(to((await run(minutes(7))).messages, MEMBER)).toHaveLength(1);
  });
});
