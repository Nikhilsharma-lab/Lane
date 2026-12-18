import { describe, expect, it } from "vitest";
import {
  canComment,
  canContribute,
  canCreateRequests,
  FREE_ROLES,
  PAID_ROLES,
  type WorkspacePermission,
} from "./role-rules";

describe("canCreateRequests", () => {
  // #285: the one rule behind New Request on the list's Open group, /intake and Impact. A Viewer files nothing.
  it("lets Admins and Members create Requests, and not Viewers", () => {
    expect(canCreateRequests("admin")).toBe(true);
    expect(canCreateRequests("member")).toBe(true);
    expect(canCreateRequests("viewer")).toBe(false);
  });
});

describe("canComment", () => {
  // #661 (spec #660): commenting is its own rule. A Viewer comments while the contribute rule still refuses them.
  it("lets every role comment, a Viewer included, without letting a Viewer contribute", () => {
    expect(canComment("admin")).toBe(true);
    expect(canComment("member")).toBe(true);
    expect(canComment("viewer")).toBe(true);
    expect(canContribute("viewer")).toBe(false);
  });

  // #667: a role Lane doesn't know grants nothing, commenting included.
  it("refuses a role that isn't one of Lane's", () => {
    expect(canComment("owner" as WorkspacePermission)).toBe(false);
  });
});

describe("seats (#215, #667)", () => {
  it("makes Admins and Members the paid seats and Viewers the only free role", () => {
    expect(PAID_ROLES).toEqual(["admin", "member"]);
    expect(FREE_ROLES).toEqual(["viewer"]);
  });
});
