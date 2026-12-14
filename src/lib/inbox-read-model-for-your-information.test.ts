import { describe, expect, it } from "vitest";
import { notificationRow } from "@/components/shell/notification-copy";
import { buildInbox, type InboxViewer, type StoredNotification } from "./inbox-read-model";

// Seam 3 (spec #195): the Inbox read model, pure, given the workspace's records and the person: its
// For-your-information items. Needs-you items are in inbox-read-model.test.ts.
const MEMBER: InboxViewer = { userId: "user_member", role: "member" };
const GUEST: InboxViewer = { userId: "user_guest", role: "guest" };
const AT = (minute: number) => new Date(Date.UTC(2026, 9, 25, 9, minute));

let next = 0;
function stored(over: Partial<StoredNotification> = {}): StoredNotification {
  next += 1;
  return {
    id: `n${next}`,
    userId: MEMBER.userId,
    type: "comment_added",
    requestId: "req_a",
    requestCreatedBy: "user_requester",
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
      stored({ id: "invite", type: "invite_accepted", requestId: null, requestCreatedBy: null, createdAt: AT(4) }),
    ];
    expect(ids(MEMBER, rows)).toEqual(["comment", "invite", "good", "done", "picked"]);
  });

  it("holds the kinds #622 adds: Release recorded, Closed, a handover, taken on, a Guest submission, a mention and a Concern for whoever asked", () => {
    const rows = [
      stored({ id: "release", type: "release_recorded", createdAt: AT(1) }),
      stored({ id: "closed", type: "request_closed", detail: "without_result", createdAt: AT(2) }),
      stored({ id: "handover", type: "handed_over", createdAt: AT(3) }),
      stored({ id: "taken", type: "taken_on", createdAt: AT(4) }),
      stored({ id: "guest", type: "guest_submitted", createdAt: AT(5) }),
      stored({ id: "mention", type: "mentioned", createdAt: AT(6) }),
      stored({ id: "concern", type: "review_concern", detail: "Too risky", createdAt: AT(7) }),
    ];
    expect(ids(MEMBER, rows)).toEqual(["concern", "mention", "guest", "taken", "handover", "closed", "release"]);
  });

  it("leaves out what is not For your information: review asks, resets and reminders", () => {
    const rows = [
      "review_requested",
      "review_reset",
      "review_responded",
      "release_reminder",
      "result_due_soon",
      "result_due",
      "result_overdue",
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

  it("shows a Member items about Requests someone else submitted", () => {
    expect(ids(MEMBER, [stored({ id: "assigned", requestCreatedBy: "user_requester" })])).toEqual(["assigned"]);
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
  it.each(["admin", "member", "viewer", "guest"] as const)("reads “mentioned you” for a %s", (role) => {
    const viewer: InboxViewer = { userId: `user_${role}`, role };
    const row = stored({ id: "mention", type: "mentioned", userId: viewer.userId, actorName: "Sam Lee" });
    const [item] = buildInbox(
      viewer,
      { notifications: [{ ...row, requestCreatedBy: viewer.userId }], requests: [] },
      NOW,
    ).forYourInformation;
    expect(notificationRow({ ...item, readAt: null })).toMatchObject({
      primary: "LAN-12 · Checkout copy",
      secondary: "Sam Lee mentioned you",
    });
  });
});

describe("Inbox read model: Guests", () => {
  const forGuest = (over: Partial<StoredNotification>) => stored({ userId: GUEST.userId, ...over });

  it("shows a Guest items about their own submissions", () => {
    const rows = [
      forGuest({ id: "picked", type: "request_picked_up", requestCreatedBy: GUEST.userId }),
      forGuest({ id: "comment", type: "comment_added", requestCreatedBy: GUEST.userId }),
    ];
    expect(ids(GUEST, rows)).toEqual(["comment", "picked"]);
  });

  it("hides items about other people's Requests and workspace-wide events from a Guest", () => {
    const rows = [
      forGuest({ id: "other", requestCreatedBy: "user_requester" }),
      forGuest({ id: "invite", type: "invite_accepted", requestId: null, requestCreatedBy: null }),
    ];
    expect(ids(GUEST, rows)).toEqual([]);
  });

  it("shows a Guest that their submission was taken on and Closed, and nothing about anyone else's", () => {
    const rows = [
      forGuest({ id: "taken", type: "taken_on", requestCreatedBy: GUEST.userId, createdAt: AT(1) }),
      forGuest({ id: "closed", type: "request_closed", requestCreatedBy: GUEST.userId, createdAt: AT(2) }),
      forGuest({ id: "other", type: "release_recorded", requestCreatedBy: "user_requester", createdAt: AT(3) }),
    ];
    expect(ids(GUEST, rows)).toEqual(["closed", "taken"]);
  });

  it("shows a Guest a mention on their own submission, and none on anyone else's", () => {
    const rows = [
      forGuest({ id: "own", type: "mentioned", requestCreatedBy: GUEST.userId }),
      forGuest({ id: "other", type: "mentioned", requestCreatedBy: "user_requester" }),
    ];
    expect(ids(GUEST, rows)).toEqual(["own"]);
  });

  it("clears a Guest's read items too", () => {
    expect(ids(GUEST, [forGuest({ requestCreatedBy: GUEST.userId, readAt: AT(40) })])).toEqual([]);
  });
});
