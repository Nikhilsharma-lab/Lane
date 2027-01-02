import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { DropdownItem } from "@/components/arc/dropdown-menu/dropdown-menu";
import { ToastStackProvider } from "@/components/arc/toast-stack/toast-stack";
import { AppProviders } from "@/test/app-providers";
import type { RequestComment, RequestDetail } from "./detail-view";
import { bar, slot, text } from "./request-page-bar-fixtures";

// The page's islands render for real; only the router and the server actions they import are stand-ins.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/requests/request-1",
}));
vi.mock("@/app/(app)/requests/[id]/actions", () => ({
  addComment: vi.fn(),
  pickUpRequest: vi.fn(),
  markDone: vi.fn(),
  undoMarkDone: vi.fn(),
  setRequestPriority: vi.fn(),
  deleteRequest: vi.fn(),
  getAttachmentDownloadUrl: vi.fn(),
}));
// Radix draws a menu's items only once it opens in a browser, so the test reads what More actions is given.
const menus = vi.hoisted(() => [] as { label: string; items: DropdownItem[] }[]);
vi.mock("@/components/arc/dropdown-menu/dropdown-menu", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/arc/dropdown-menu/dropdown-menu")>();
  return {
    ...actual,
    DropdownMenu: (props: Parameters<typeof actual.DropdownMenu>[0]) => {
      menus.push({ label: props.label, items: props.items });
      return createElement(actual.DropdownMenu, props);
    },
  };
});

import { RequestDetailPane } from "./request-detail-pane";

/** An Open Request the reader filed while they were still a Member. */
const request = {
  id: "request-1",
  requestNumber: 7,
  priority: "none",
  title: "Checkout fails on mobile",
  description: "People can't pay on phones.",
  affectedPeople: null,
  desiredChange: null,
  observedEvidence: null,
  uncertainty: null,
  usefulLink: null,
  reframedProblem: null,
  extractedSolution: null,
  classification: "problem",
  status: "open",
  assignedTo: null,
  createdBy: "user_reader",
  createdAt: new Date("2026-10-20T10:00:00Z"),
  creatorName: "Robin",
  assigneeName: null,
  agreementRevision: 1,
} as unknown as RequestDetail;

const render = (readOnly: boolean, comments: RequestComment[] = []) => {
  menus.length = 0;
  const markup = renderToStaticMarkup(
    createElement(
      ToastStackProvider,
      null,
      createElement(
        AppProviders,
        null,
        createElement(RequestDetailPane, {
          request,
          comments,
          attachments: [],
          returnHref: "/",
          orgId: "org_test",
          currentUserId: "user_reader",
          viewerName: "Robin",
          isAdmin: false,
          readOnly,
        }),
      ),
    ),
  );
  const more = menus.filter((menu) => menu.label === "More actions").flatMap((menu) => menu.items);
  return { markup, more: new Set(more.map((item) => item.label)) };
};

describe("a Request page for a Viewer (#210)", () => {
  // #661 (spec #660), #718: a Viewer has the comment box and still no move, edit, delete or priority; the bar says
  // where the Request stands, never what a Viewer can't do.
  it("reads in full with the comment box, and no move, edit or delete, even on a Request they filed", () => {
    const member = render(false);
    const viewer = render(true);
    // The same Request, read by its creator as a Member: the controls are there, so their absence below means something.
    expect(slot(member.markup).buttons).toEqual(["Pick up"]);
    expect(member.markup).toMatch(/<textarea[^>]*aria-label="Comment"/);
    expect(member.more).toEqual(new Set(["Copy link", "Copy code", "Subscribe", "Edit Request", "Delete Request"]));
    expect(member.markup).toContain(`aria-label="Priority: `);

    expect(viewer.markup).toContain("Checkout fails on mobile");
    expect(viewer.markup).toContain("People can&#x27;t pay on phones.");
    expect(slot(viewer.markup)).toEqual({ buttons: [], lines: ["Waiting for someone to pick it up"] });
    expect(viewer.markup).toMatch(/<textarea[^>]*aria-label="Comment"/);
    expect(viewer.more).toEqual(new Set(["Copy link", "Copy code", "Subscribe"]));
    expect(viewer.markup).not.toContain(`aria-label="Edit Request"`);
    expect(viewer.markup).not.toContain(`aria-label="Delete Request"`);
    expect(viewer.markup).not.toContain(`aria-label="Priority: `);
    expect(text(bar(viewer.markup))).not.toMatch(/You can comment|can’t change/);
    // With no comments yet, the Activity stream still reads who requested it, for both.
    for (const { markup } of [viewer, member]) expect(text(markup)).toMatch(/requested this ·/);
  });
  it("renders saved comments through Arc without exposing unsupported thread mutations", () => {
    const comments = [
      {
        id: "comment-1",
        authorName: "Robin",
        body: "The checkout problem is reproducible.",
        createdAt: new Date("2026-10-20T11:00:00Z"),
      },
    ];
    for (const readOnly of [true, false]) {
      const { markup } = render(readOnly, comments);
      // The Activity section and the comment box after it.
      const conversation = markup.slice(markup.indexOf('<section id="activity"'), markup.indexOf("</form>"));
      expect(markup).toContain('<section id="activity"');
      expect(conversation).toContain('aria-label="Comment by Robin"');
      expect(conversation).toContain("The checkout problem is reproducible.");
      expect(conversation).toContain('dateTime="2026-10-20T11:00:00.000Z"');
      expect(conversation).not.toMatch(/>(?:Reply|Edit|Delete|Resolve)<|aria-label="Add reaction"/);
      expect(conversation?.includes("<textarea")).toBe(true);
    }
  });
});
