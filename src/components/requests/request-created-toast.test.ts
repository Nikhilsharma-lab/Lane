import { describe, expect, it, vi } from "vitest";
import { followUpCreatedToast, requestCreatedToast } from "./request-created-toast";

describe("followUpCreatedToast (#565)", () => {
  it("names the follow-up and offers to open it when the list shows it", () => {
    const onOpen = vi.fn();
    const toast = followUpCreatedToast({ onOpen });
    expect(toast).toMatchObject({
      type: "success",
      title: "Follow-up Request created",
      description: "Open and ready to be picked up.",
      action: { label: "Open Request" },
    });
    expect(toast.duration).toBeUndefined();
    expect(toast.action?.onClick).toBe(onOpen);
  });

  it("says when the list's filters hide it, and offers Show it for 10 seconds", () => {
    const onShow = vi.fn();
    const toast = followUpCreatedToast({ hidden: true, onShow });
    expect(toast).toMatchObject({
      type: "success",
      title: "Follow-up Request created",
      description: "It’s hidden by your current filters.",
      action: { label: "Show it" },
      duration: 10_000,
    });
    expect(toast.action?.onClick).toBe(onShow);
  });

  it("says what a new Request's toast says, so the two change together", () => {
    expect(followUpCreatedToast({}).description).toBe(requestCreatedToast({}).description);
    expect(followUpCreatedToast({ hidden: true }).description).toBe(requestCreatedToast({ hidden: true }).description);
  });
});
