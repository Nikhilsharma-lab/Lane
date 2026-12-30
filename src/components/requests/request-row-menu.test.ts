import { describe, expect, it } from "vitest";
import type { ContextMenuItem } from "@/components/arc/context-menu/context-menu";
import { withGoToOriginal } from "./request-row-menu";

/**
 * #562 (Nikhil, 2026-12-10): a top-level follow-up whose Original Request shows elsewhere in the list has "Go to
 * LAN-n" in its row menu, the keyboard's way to the "Follow-up of LAN-n" button's jump. It sits with the follow-up
 * item: after Create follow-up Request, or in a section of its own just before Copy.
 */

const item = (id: string, separatorBefore?: boolean): ContextMenuItem => ({ id, label: id, separatorBefore });
const shape = (items: ContextMenuItem[]) =>
  items.map(({ id, label, separatorBefore }) => [id, label, !!separatorBefore]);
const goTo = (show = () => {}) => ({ code: "LAN-8", show });

describe("the row menu's Go to LAN-n (#562)", () => {
  it("follows Create follow-up Request, in the same section", () => {
    const items = [item("lifecycle"), item("status", true), item("follow-up", true), item("copy", true)];
    expect(shape(withGoToOriginal(items, goTo()))).toEqual([
      ["lifecycle", "lifecycle", false],
      ["status", "status", true],
      ["follow-up", "follow-up", true],
      ["go-to-original", "Go to LAN-8", false],
      ["copy", "copy", true],
    ]);
  });

  it("makes its own section before Copy when the row offers no follow-up, as a Viewer's menu", () => {
    expect(shape(withGoToOriginal([item("copy")], goTo()))).toEqual([
      ["go-to-original", "Go to LAN-8", true],
      ["copy", "copy", true],
    ]);
    expect(shape(withGoToOriginal([item("status"), item("copy", true)], goTo()))).toEqual([
      ["status", "status", false],
      ["go-to-original", "Go to LAN-8", true],
      ["copy", "copy", true],
    ]);
  });

  it("does the Follow-up of button's jump", () => {
    const jumps: string[] = [];
    const items = withGoToOriginal(
      [item("copy")],
      goTo(() => jumps.push("LAN-8")),
    );
    items.find((entry) => entry.id === "go-to-original")!.onSelect!();
    expect(jumps).toEqual(["LAN-8"]);
  });

  it("leaves the menu as it is on a row without the Follow-up of button", () => {
    const items = [item("status"), item("copy", true)];
    expect(withGoToOriginal(items, null)).toBe(items);
  });
});
