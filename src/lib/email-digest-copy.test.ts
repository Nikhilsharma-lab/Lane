/**
 * #626 seam 4 (spec #620, "The email digest"): the email itself: subject, body, footer and both headers, for one item,
 * several and an overflow. Delivery runs with the recording messenger, the in-memory email pause and a controlled
 * `now`, against the real test database with member rows in all four roles; nothing touches the network.
 */
import { describe, expect, it, vi } from "vitest";
import { APP, JOINED, T0, address, digestWorkspace, minutes } from "@/test/digest-fixtures";
import { digestMessage, type DigestItem } from "./email-digest";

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

  // Subjects are fixed strings (CODING_STANDARDS.md; Nikhil, 2026-12-15): Lane's own words for the kinds and their
  // counts. Who acted, the Request and the workspace are in the body, never the subject.
  it("for one item: its kind as its subject, the comment's text with names, the footer and both headers", async () => {
    const id = await request("Search filters keep resetting");
    await commented(MEMBER, "mentioned", id, T0, `<@${MEMBER}>, can you check\nthe empty state?`);
    const [digest] = to((await run(minutes(5))).messages, MEMBER);
    const n = await code(id);
    const { links, text } = await footer(MEMBER);
    expect(digest.subject).toBe("You were mentioned in Lane");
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
    expect(digest.subject).toBe("1 review needs you, 1 comment and 1 more in Lane");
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
    expect(to((await run(minutes(6))).messages, MEMBER).map((m) => m.subject)).toEqual(["2 reviews need you in Lane"]);

    const id = await request("Search filters keep resetting");
    await commented(MEMBER, "mentioned", id, minutes(10), "First");
    await commented(MEMBER, "mentioned", id, minutes(11), "Second");
    expect(to((await run(minutes(20))).messages, MEMBER).map((m) => m.subject)).toEqual(["2 mentions in Lane"]);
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
    expect(digest.subject).toBe("2 reviews need you, and 21 Requests picked up in Lane");
    expect(digest.text.match(/Waiting for your review/g)).toHaveLength(2);
    expect(digest.text.match(/Sam Lee picked it up/g)).toHaveLength(18);
    expect(digest.text).toContain(
      `${APP}/requests/${id}\n\nAnd 3 more in your Inbox: ${APP}/inbox\n\nYou’re getting this`,
    );
  });
});

// The subject names up to two kinds, by a fixed order of importance (Needs you first), and counts the rest (Nikhil,
// 2026-12-15). Pure: what digestMessage says for items of these kinds.
describe("the subject", () => {
  let n = 0;
  const NEEDS_YOU = ["review", "concern", "record_release", "result_due"];
  const of = (kind: string, count = 1): DigestItem[] =>
    Array.from({ length: count }, () => ({
      key: `k${n++}`,
      kind: kind as DigestItem["kind"],
      requestId: "r1",
      at: T0,
      needsYou: NEEDS_YOU.includes(kind),
      soon: true,
      event: "Something happened",
      requestLine: "LAN-1 · A Request",
      details: [],
    }));
  const subject = (...groups: DigestItem[][]) =>
    digestMessage(
      { listed: groups.flat(), left: [] },
      { workspace: "Acme Design", address: "a@example.test", links: { appUrl: APP, settings: "s", unsubscribe: "u" } },
    ).subject;

  it.each([
    ["review", "A review is waiting for you in Lane", "2 reviews need you in Lane"],
    ["concern", "A Concern was raised on your Request in Lane", "2 Concerns need you in Lane"],
    ["result_due", "A result is due in Lane", "2 results due in Lane"],
    ["record_release", "A release is waiting to be recorded in Lane", "2 releases to record in Lane"],
    ["mentioned", "You were mentioned in Lane", "2 mentions in Lane"],
    ["handed_over", "A Request was handed to you in Lane", "2 Requests handed to you in Lane"],
    ["guest_submitted", "A Guest submitted a Request in Lane", "2 Guest submissions in Lane"],
    ["taken_on", "Your Request was taken on in Lane", "2 Requests taken on in Lane"],
    ["review_concern", "A Reviewer raised a Concern in Lane", "2 Concerns raised in Lane"],
    ["review_looks_good", "A Reviewer said it looks good in Lane", "2 Looks good answers in Lane"],
    ["comment_added", "New comment on a Request in Lane", "2 comments in Lane"],
    ["request_closed", "A Request was closed in Lane", "2 Requests closed in Lane"],
    ["release_recorded", "A release was recorded in Lane", "2 releases recorded in Lane"],
    ["request_done", "A Request was marked Done in Lane", "2 Requests marked Done in Lane"],
    ["request_picked_up", "A Request was picked up in Lane", "2 Requests picked up in Lane"],
  ])("for %s says what it is alone, and counts several", (kind, one, two) => {
    expect(subject(of(kind))).toBe(one);
    expect(subject(of(kind, 2))).toBe(two);
  });

  it("names two kinds, Needs you first, and counts the rest as more", () => {
    expect(subject(of("comment_added", 3), of("review", 2))).toBe("2 reviews need you, and 3 comments in Lane");
    expect(subject(of("comment_added", 4), of("mentioned"))).toBe("1 mention and 4 comments in Lane");
    expect(subject(of("request_done"), of("comment_added", 3), of("mentioned", 2), of("result_due"))).toBe(
      "1 result due, 2 mentions and 4 more in Lane",
    );
  });

  it("puts the kinds in one order: Needs you, then what came to you, then review answers, then activity", () => {
    const order = [
      "concern",
      "review",
      "result_due",
      "record_release",
      "mentioned",
      "handed_over",
      "guest_submitted",
      "taken_on",
      "review_concern",
      "review_looks_good",
      "comment_added",
      "request_closed",
      "release_recorded",
      "request_done",
      "request_picked_up",
    ];
    for (let i = 0; i + 1 < order.length; i++) {
      const pair = subject(of(order[i + 1], 2), of(order[i], 2));
      const first = subject(of(order[i], 2)).replace(" in Lane", "");
      expect(pair.startsWith(first), `${order[i]} before ${order[i + 1]}: ${pair}`).toBe(true);
    }
  });
});
