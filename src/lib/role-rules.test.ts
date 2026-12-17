import { describe, expect, it } from "vitest";
import { canComment, canContribute, canCreateRequests } from "./role-rules";

describe("canCreateRequests", () => {
  // #285: the one rule behind New Request on the list's Open group, /intake and Impact. A Viewer files nothing; a
  // Guest still files their own Requests until #314 changes this rule.
  it("lets Admins, Members and Guests create Requests, and not Viewers", () => {
    expect(canCreateRequests("admin")).toBe(true);
    expect(canCreateRequests("member")).toBe(true);
    expect(canCreateRequests("guest")).toBe(true);
    expect(canCreateRequests("viewer")).toBe(false);
  });
});

describe("canComment", () => {
  // #661 (spec #660): commenting is its own rule. A Viewer comments while the contribute rule still refuses them.
  it("lets every role comment, a Viewer included, without letting a Viewer contribute", () => {
    expect(canComment("admin")).toBe(true);
    expect(canComment("member")).toBe(true);
    expect(canComment("guest")).toBe(true);
    expect(canComment("viewer")).toBe(true);
    expect(canContribute("viewer")).toBe(false);
  });
});
