import { describe, expect, it } from "vitest";
import { notificationRow } from "./notification-copy";
import { buildInbox, type InboxViewer, type StoredNotification } from "./inbox-read-model";

// Seam 3 (spec #195): the Inbox read model, pure, given the workspace's records and the person: its
// For-your-information items. Needs-you items are in inbox-read-model.test.ts.
const MEMBER: InboxViewer = { userId: "user_member", role: "member" };
const VIEWER: InboxViewer = { userId: "user_viewer", role: "viewer" };
const AT = (minute: number) => new Date(Date.UTC(2026, 9, 25, 9, minute));

let next = 0;
function stored(over: Partial<StoredNotification> = {}): StoredNotification {
  next += 1;
  return {
    id: `n${next}`,
    userId: MEMBER.userId,
    type: "comment_added",
    requestId: "req_a",
    readAt: null,
    createdAt: AT(next),
    actorName: "Priya",
    requestTitle: "Checkout copy",
    requestNumber: 12,
    reframedProblem: "Customers cannot find the delivery date",
    detail: null,
    ...over,
  };
}
const NOW = { now: new Date("2026-10-25T12:00:00Z") };
const ids = (viewer: InboxViewer, rows: StoredNotification[]) =>
  buildInbox(viewer, { notifications: rows, requests: [] }, NOW).forYourInformation.map((item) => item.id);

describe("Inbox read model: For your information", () => {
  it("holds picked up, Done, comments, Looks good and invite accepted, newest first", () => {
    const rows = [
      stored({ id: "picked", type: "request_picked_up", createdAt: AT(1) }),
      stored({ id: "done", type: "request_done", createdAt: AT(2) }),
      stored({ id: "comment", type: "comment_added", createdAt: AT(5) }),
      stored({ id: "good", type: "review_looks_good", createdAt: AT(3) }),
      stored({ id: "invite", type: "invite_accepted", requestId: null, createdAt: AT(4) }),
    ];
    expect(ids(MEMBER, rows)).toEqual(["comment", "invite", "good", "done", "picked"]);
  });

  it("holds the kinds #622 adds: Release recorded, Closed, a handover, a mention and a Concern for whoever asked", () => {
    const rows = [
      stored({ id: "release", type: "release_recorded", createdAt: AT(1) }),
      stored({ id: "closed", type: "request_closed", detail: "without_result", createdAt: AT(2) }),
      stored({ id: "handover", type: "handed_over", createdAt: AT(3) }),
      stored({ id: "mention", type: "mentioned", createdAt: AT(6) }),
      stored({ id: "concern", type: "review_concern", detail: "Too risky", createdAt: AT(7) }),
    ];
    expect(ids(MEMBER, rows)).toEqual(["concern", "mention", "handover", "closed", "release"]);
  });

  it("leaves out what is not For your information: review asks, resets, reminders and the retired take-on kinds", () => {
    const rows = [
      "review_requested",
      "review_reset",
      "review_responded",
      "release_reminder",
      "result_due_soon",
      "result_due",
      "result_overdue",
      "taken_on",
      "guest_submitted",
    ].map((type) => stored({ type }));
    expect(ids(MEMBER, rows)).toEqual([]);
  });

  it("clears an item once it is read, and keeps the unread ones", () => {
    const rows = [stored({ id: "unread" }), stored({ id: "read", readAt: AT(30) })];
    expect(ids(MEMBER, rows)).toEqual(["unread"]);
  });

  it("is empty once everything is read", () => {
    const rows = [stored({ readAt: AT(30) }), stored({ type: "request_done", readAt: AT(31) })];
    expect(buildInbox(MEMBER, { notifications: rows, requests: [] }, NOW)).toEqual({
      needsYou: [],
      forYourInformation: [],
    });
  });

  it("holds only the person's own items", () => {
    const rows = [stored({ id: "mine" }), stored({ id: "theirs", userId: "user_other" })];
    expect(ids(MEMBER, rows)).toEqual(["mine"]);
  });

  // #666 (spec #660): everyone sees every Request, so nobody's items are narrowed to Requests they filed.
  it("shows a Viewer every item addressed to them, about any Request or none", () => {
    const rows = [
      stored({ id: "comment", userId: VIEWER.userId }),
      stored({ id: "invite", type: "invite_accepted", requestId: null, userId: VIEWER.userId }),
    ];
    expect(ids(VIEWER, rows)).toEqual(["invite", "comment"]);
  });

  it("carries what the row needs to say what happened, and nothing about who the reader is", () => {
    const [item] = buildInbox(
      MEMBER,
      { notifications: [stored({ id: "x", type: "request_done", detail: null })], requests: [] },
      NOW,
    ).forYourInformation;
    expect(item).toEqual({
      id: "x",
      type: "request_done",
      requestId: "req_a",
      readAt: null,
      createdAt: item.createdAt,
      actorName: "Priya",
      requestTitle: "Checkout copy",
      requestNumber: 12,
      reframedProblem: "Customers cannot find the delivery date",
      detail: null,
    });
  });
});

describe("Inbox read model: a mention (#623)", () => {
  it.each(["admin", "member", "viewer"] as const)("reads “mentioned you” for a %s", (role) => {
    const viewer: InboxViewer = { userId: `user_${role}`, role };
    const row = stored({ id: "mention", type: "mentioned", userId: viewer.userId, actorName: "Sam Lee" });
    const [item] = buildInbox(viewer, { notifications: [row], requests: [] }, NOW).forYourInformation;
    expect(notificationRow({ ...item, readAt: null })).toMatchObject({
      primary: "LAN-12 · Checkout copy",
      secondary: "Sam Lee mentioned you",
    });
  });
});
