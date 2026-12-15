/**
 * #626 seam 4 (spec #620, "The email digest"): the email itself: subject, body, footer and both headers, for one item,
 * several and an overflow. Delivery runs with the recording messenger, the in-memory email pause and a controlled
 * `now`, against the real test database with member rows in all four roles; nothing touches the network.
 */
import { describe, expect, it, vi } from "vitest";
import { APP, JOINED, T0, address, digestWorkspace, minutes } from "@/test/digest-fixtures";

vi.mock("./session", () => ({ readSession: vi.fn(async () => null) }));

const { ORG, MEMBER, request, code, item, commented, askedToReview, prefer, run, to } = digestWorkspace("copy");

describe("the email itself", () => {
  const footer = async (userId: string) => {
    const { unsubscribeLinks } = await import("./unsubscribe");
    const links = unsubscribeLinks({ orgId: ORG, userId }, { appUrl: APP });
    return {
      links,
      text: [
        `You’re getting this because notifications are on for Acme Design. Lane sends them to ${address(userId)}.`,
        `Choose what you get: ${APP}/settings/profile?section=notifications`,
        `Turn off notifications from Acme Design: ${links.page}`,
      ].join("\n"),
    };
  };

  // Subjects are fixed strings, counts only (CODING_STANDARDS.md; Nikhil, 2026-12-15): who acted, the Request and the
  // workspace are in the body, never the subject.
  it("for one item: the count as its subject, the comment's text with names, the footer and both headers", async () => {
    const id = await request("Search filters keep resetting");
    await commented(MEMBER, "mentioned", id, T0, `<@${MEMBER}>, can you check\nthe empty state?`);
    const [digest] = to((await run(minutes(5))).messages, MEMBER);
    const n = await code(id);
    const { links, text } = await footer(MEMBER);
    expect(digest.subject).toBe("1 new thing to read in Lane");
    expect(digest.text).toBe(
      [
        "Acme Design",
        "",
        "For your information",
        "",
        "Sam Lee mentioned you",
        `LAN-${n} · Search filters keep resetting`,
        "@Mira Member, can you check the empty state?",
        `${APP}/requests/${id}`,
        "",
        text,
      ].join("\n"),
    );
    expect(digest.headers).toEqual({
      "List-Unsubscribe": `<${links.oneClick}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    });
  });

  it("for several with something that needs you: the counts, then Needs you above the rest, each newest first", async () => {
    await prefer(MEMBER, { allActivity: true, activitySince: JOINED });
    const asked = await askedToReview(MEMBER, minutes(2), "Checkout drop-off", "Is the copy right?");
    const id = await request("Search filters keep resetting");
    await item(MEMBER, "request_picked_up", id, T0);
    await commented(MEMBER, "comment_added", id, minutes(1), "x".repeat(300));
    const [digest] = to((await run(minutes(7))).messages, MEMBER);
    const [one, two] = [await code(asked), await code(id)];
    expect(digest.subject).toBe("1 thing needs you in Lane, and 2 to read");
    expect(digest.text).toBe(
      [
        "Acme Design",
        "",
        "Needs you",
        "",
        "Waiting for your review",
        `LAN-${one} · Checkout drop-off`,
        "Question: Is the copy right?",
        `${APP}/requests/${asked}`,
        "",
        "For your information",
        "",
        "Sam Lee commented",
        `LAN-${two} · Search filters keep resetting`,
        `${"x".repeat(279)}…`,
        `${APP}/requests/${id}`,
        "",
        "Sam Lee picked it up",
        `LAN-${two} · Search filters keep resetting`,
        `${APP}/requests/${id}`,
        "",
        (await footer(MEMBER)).text,
      ].join("\n"),
    );
  });

  it("names the counts when everything needs you, and when nothing does", async () => {
    await askedToReview(MEMBER, T0, "First review");
    await askedToReview(MEMBER, minutes(1), "Second review");
    expect(to((await run(minutes(6))).messages, MEMBER).map((m) => m.subject)).toEqual(["2 things need you in Lane"]);

    const id = await request("Search filters keep resetting");
    await commented(MEMBER, "mentioned", id, minutes(10), "First");
    await commented(MEMBER, "mentioned", id, minutes(11), "Second");
    expect(to((await run(minutes(20))).messages, MEMBER).map((m) => m.subject)).toEqual([
      "2 new things to read in Lane",
    ]);
  });

  // The item links to its comment (its detail), so the text never comes from a lookalike comment.
  it("gives each comment item its own comment's text, even two posted by one person in one moment", async () => {
    const id = await request("Search filters keep resetting");
    await commented(MEMBER, "mentioned", id, T0, "First, at the same moment");
    await commented(MEMBER, "mentioned", id, T0, "Second, at the same moment");
    const [digest] = to((await run(minutes(5))).messages, MEMBER);
    expect(digest.text.match(/First, at the same moment/g)).toHaveLength(1);
    expect(digest.text.match(/Second, at the same moment/g)).toHaveLength(1);
  });

  it("for an overflow: the subject counts every item, and the body ends its list with what's left", async () => {
    await prefer(MEMBER, { allActivity: true, activitySince: JOINED });
    await askedToReview(MEMBER, T0, "First review");
    await askedToReview(MEMBER, T0, "Second review");
    const id = await request("Busy thread");
    for (let n = 0; n < 21; n++) await item(MEMBER, "request_picked_up", id, minutes(n / 10));
    const [digest] = to((await run(minutes(6))).messages, MEMBER);
    expect(digest.subject).toBe("2 things need you in Lane, and 21 to read");
    expect(digest.text.match(/Waiting for your review/g)).toHaveLength(2);
    expect(digest.text.match(/Sam Lee picked it up/g)).toHaveLength(18);
    expect(digest.text).toContain(
      `${APP}/requests/${id}\n\nAnd 3 more in your Inbox: ${APP}/inbox\n\nYou’re getting this`,
    );
  });
});
