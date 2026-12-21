/**
 * #626 seam 4 (spec #620, "The email digest"): the email pause holding digests, the switch-on cut-off, and reports
 * holding totals only. Delivery runs with the recording messenger, the in-memory email pause and a controlled `now`,
 * against the real test database with member rows in all three roles; nothing touches the network.
 */
import { describe, expect, it, vi } from "vitest";
import { JOINED, T0, address, digestWorkspace, minutes, sender } from "@/test/digest-fixtures";
import { createInMemoryEmailPause } from "./email-pause";

vi.mock("./session", () => ({ readSession: vi.fn(async () => null) }));

const { ADMIN, MEMBER, VIEWER, connection, request, commented, askedToReview, run, to } = digestWorkspace("held");

describe("holding and cutting off", () => {
  it("holds every digest while the email pause is on, then sends what is still unread once it lifts", async () => {
    const id = await request("Search filters keep resetting");
    await commented(MEMBER, "mentioned", id, T0, "Still unread");
    const read = await commented(ADMIN, "mentioned", id, minutes(1), "Read while held");
    const emailPause = createInMemoryEmailPause();
    await emailPause.pause(T0);
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      const held = await run(minutes(10), { messenger: sender(), emailPause });
      expect(held.messages).toEqual([]);
      expect(held.report.sent).toBe(0);
    } finally {
      info.mockRestore();
    }
    await connection`update notifications set read_at = ${minutes(20)} where id = ${read}`;
    const tomorrow = new Date("2026-10-29T09:00:00Z");
    const lifted = await run(tomorrow, { messenger: sender(), emailPause });
    expect(lifted.messages.map((m) => m.to)).toEqual([address(MEMBER)]);
    expect(lifted.messages[0].text).toContain("Still unread");
  });

  it("never emails an item from before the cut-off", async () => {
    const id = await request("Search filters keep resetting");
    await commented(MEMBER, "mentioned", id, T0, "Before the cut-off");
    await askedToReview(MEMBER, T0);
    expect(to((await run(minutes(10), { cutoff: minutes(1) })).messages, MEMBER)).toEqual([]);
    await commented(MEMBER, "mentioned", id, minutes(20), "After the cut-off");
    const [digest] = to((await run(minutes(30), { cutoff: minutes(1) })).messages, MEMBER);
    expect(digest.text).toContain("After the cut-off");
    expect(digest.text).not.toContain("Before the cut-off");
    expect(digest.text).not.toContain("Waiting for your review");
  });

  // The cut-off is the switch-on's (#628). Missing or not a time, it never means "no cut-off": nothing is sent.
  it("sends no email while the cut-off is missing or not a time, says so, and sends once it is set", async () => {
    const id = await request("Search filters keep resetting");
    await commented(MEMBER, "mentioned", id, T0, "Can you check?");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      for (const cutoff of ["", "next Monday"]) {
        vi.stubEnv("LANE_NOTIFICATIONS_CUTOFF", cutoff);
        const refused = await run(minutes(10), { messenger: sender(), cutoff: undefined });
        expect(refused.messages).toEqual([]);
        expect(refused.report).toEqual({ sent: 0, skipped: 0, failed: 1 });
      }
      expect(error).toHaveBeenCalledWith(
        "[notifications] LANE_NOTIFICATIONS_CUTOFF is not a time, so nothing is sent by email or Slack DM",
      );
    } finally {
      error.mockRestore();
    }
    vi.stubEnv("LANE_NOTIFICATIONS_CUTOFF", JOINED.toISOString());
    const sent = await run(minutes(11), { messenger: sender(), cutoff: undefined });
    expect(to(sent.messages, MEMBER)).toHaveLength(1);
  });

  it("reports totals only", async () => {
    const id = await request("Search filters keep resetting");
    await commented([MEMBER, VIEWER], "mentioned", id, T0, "Can you both check this?");
    const { report } = await run(minutes(5));
    expect(report).toEqual({ sent: 2, skipped: 0, failed: 0 });
  });
});
