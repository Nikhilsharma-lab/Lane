import { describe, expect, it } from "vitest";
import { notificationEvent, notificationRow, type NotificationCopyInput } from "./notification-copy";

// Plan item 2.7: rows read the Request, "Done" is a status, and only unread rows say so.
const base: NotificationCopyInput = {
  type: "comment_added",
  actorName: "Aditi Rao",
  requestTitle: "Delivery date on checkout",
  requestNumber: 12,
  reframedProblem: "Customers cannot find the delivery date before checkout",
  readAt: null,
  detail: null,
};

describe("notificationRow", () => {
  // #284 (#235 item 2): a Request goes by the title its submitter typed, as on the Requests list.
  it("reads the saved code and the typed title, not the reframed problem", () => {
    expect(notificationRow(base).primary).toBe("LAN-12 · Delivery date on checkout");
  });

  it("falls back to the reframed problem, then to the bare code", () => {
    expect(notificationRow({ ...base, requestTitle: " " }).primary).toBe(
      "LAN-12 · Customers cannot find the delivery date before checkout",
    );
    expect(notificationRow({ ...base, reframedProblem: "  ", requestTitle: null }).primary).toBe("LAN-12");
  });

  it("says Request when the number is 0 or missing", () => {
    expect(notificationRow({ ...base, requestNumber: 0 }).primary).toBe("Request · Delivery date on checkout");
    expect(notificationRow({ ...base, requestNumber: null }).primary).toBe("Request · Delivery date on checkout");
  });

  it("capitalises Done and keeps the other event lines neutral", () => {
    expect(notificationEvent("request_done", "Aditi Rao")).toBe("Aditi Rao marked it Done");
    expect(notificationEvent("comment_added", "Aditi Rao")).toBe("Aditi Rao commented");
    expect(notificationEvent("request_picked_up", "Aditi Rao")).toBe("Aditi Rao picked it up");
    expect(notificationEvent("review_requested", "Aditi Rao")).toBe("Aditi Rao asked you to review");
    expect(notificationEvent("review_looks_good", "Aditi Rao")).toBe("Aditi Rao said it looks good");
    expect(notificationEvent("review_concern", "Aditi Rao")).toBe("Aditi Rao raised a concern");
    expect(notificationEvent("review_reset", "Aditi Rao")).toBe("Aditi Rao changed it. Please review again");
    expect(notificationEvent("review_responded", "Aditi Rao")).toBe("Aditi Rao responded to your review");
    expect(notificationEvent("invite_accepted", "Aditi Rao")).toBeNull();
    expect(notificationEvent("something_else", "Aditi Rao")).toBe("Aditi Rao updated it");
  });

  // #622 (spec #620): the new For-your-information kinds, in the same actor-first past tense.
  it("says what happened for Release recorded, a handover, taken on, a Guest submission and a mention", () => {
    expect(notificationEvent("release_recorded", "Aditi Rao")).toBe("Aditi Rao recorded the release");
    expect(notificationEvent("handed_over", "Aditi Rao")).toBe("Aditi Rao handed this Request to you");
    expect(notificationEvent("taken_on", "Aditi Rao")).toBe("Aditi Rao took it on");
    expect(notificationEvent("guest_submitted", "Aditi Rao")).toBe("A Guest submitted a Request");
    expect(notificationEvent("mentioned", "Aditi Rao")).toBe("Aditi Rao mentioned you");
  });

  it("says how a Request closed, and doesn't quote the stored marker as text", () => {
    const closed = notificationRow({ ...base, type: "request_closed", detail: "measured" }, "Jan 1, 8:00 AM");
    expect(closed.secondary).toBe("Aditi Rao closed it");
    expect(closed.detail).toBeNull();
    expect(closed.name).toBe("LAN-12 · Delivery date on checkout, Aditi Rao closed it, Jan 1, 8:00 AM, unread");
    const withoutResult = notificationRow({ ...base, type: "request_closed", detail: "without_result" });
    expect(withoutResult.secondary).toBe("Aditi Rao closed it without a result");
    expect(withoutResult.detail).toBeNull();
  });

  it("never shows the comment id a comment's or a mention's item keeps (#626)", () => {
    const id = "0b9d6f2e-2f4a-4a43-9a52-5f7a1c3f9e10";
    for (const type of ["comment_added", "mentioned"]) {
      const row = notificationRow({ ...base, type, detail: id });
      expect(row.detail).toBeNull();
      expect(row.name).not.toContain(id);
    }
  });

  it("carries the review question or concern reason as its own line and in the accessible name", () => {
    const asked = notificationRow(
      { ...base, type: "review_requested", detail: "Can we build this with the current API?" },
      "Jan 1, 8:00 AM",
    );
    expect(asked.detail).toBe("Can we build this with the current API?");
    expect(asked.name).toBe(
      "LAN-12 · Delivery date on checkout, Aditi Rao asked you to review, Can we build this with the current API?, Jan 1, 8:00 AM, unread",
    );
    expect(notificationRow({ ...base, type: "review_concern", detail: "  " }).detail).toBeNull();
    expect(notificationRow(base).detail).toBeNull();
  });

  it("renders an invite as one line with Someone as the fallback actor", () => {
    const invite = notificationRow({
      ...base,
      type: "invite_accepted",
      actorName: null,
      requestTitle: null,
      requestNumber: null,
      reframedProblem: null,
    });
    expect(invite.primary).toBe("Someone accepted your invite");
    expect(invite.secondary).toBeNull();
  });

  it("ends the accessible name in unread only for unread rows, with the time before it", () => {
    expect(notificationRow(base, "Jan 1, 8:00 AM").name).toBe(
      "LAN-12 · Delivery date on checkout, Aditi Rao commented, Jan 1, 8:00 AM, unread",
    );
    expect(notificationRow({ ...base, readAt: "2026-10-18T09:00:00.000Z" }, "Jan 1, 8:00 AM").name).toBe(
      "LAN-12 · Delivery date on checkout, Aditi Rao commented, Jan 1, 8:00 AM",
    );
    expect(notificationRow({ ...base, readAt: "2026-10-18T09:00:00.000Z" }).name).not.toMatch(/unread$/);
    expect(notificationRow(base).name).toMatch(/unread$/);
  });

  it("names each read toggle by its Request, so the rows' toggles are told apart", () => {
    expect(notificationRow(base).toggle).toBe("Mark LAN-12 read");
    expect(notificationRow({ ...base, requestNumber: 7, readAt: "2026-10-18T09:00:00.000Z" }).toggle).toBe(
      "Mark LAN-7 unread",
    );
    expect(notificationRow({ ...base, requestNumber: null }).toggle).toBe("Mark this item read");
    expect(notificationRow({ ...base, type: "invite_accepted", requestNumber: null }).toggle).toBe(
      "Mark Aditi Rao’s invite read",
    );
  });
});
