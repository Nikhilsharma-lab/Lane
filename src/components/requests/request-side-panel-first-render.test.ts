import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ToastStackProvider } from "@/components/arc/toast-stack/toast-stack";
import { AppProviders } from "@/test/app-providers";
import type { RequestRef, RequestSidePanelData } from "@/lib/data/request-side-panel";
import type { RequestDetail } from "./detail-view";

// Spec #715 (#689, #720): the side panel in the server's first render: "This Request" and its four values, the
// follow-up tree, a rule, the Requester's card and their other Requests. No Status, Submitted or due tag.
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

import { RequestDetailPane } from "./request-detail-pane";
import { READER, at, open, panel, text, visible } from "./request-page-bar-fixtures";

type Reader = { role?: "admin" | "member" | "viewer"; userId?: string };
const render = (
  request: RequestDetail,
  sidePanel: RequestSidePanelData = panel,
  { role = "member", userId = READER }: Reader = {},
) =>
  renderToStaticMarkup(
    createElement(
      ToastStackProvider,
      null,
      createElement(
        AppProviders,
        { projects: [{ id: "project-1", name: "Checkout", description: null }] },
        createElement(RequestDetailPane, {
          request,
          comments: [],
          attachments: [],
          returnHref: "/",
          orgId: "org_test",
          currentUserId: userId,
          viewerName: "Reader",
          isAdmin: role === "admin",
          readOnly: role === "viewer",
          sidePanel,
        }),
      ),
    ),
  );

/** The docked panel's markup. */
const sidePanel = (markup: string) => {
  const start = markup.indexOf("data-detail-dock");
  return markup.slice(markup.lastIndexOf("<", start), markup.indexOf("</aside>", start));
};
/** The panel as a person reads it. */
const read = (request: RequestDetail, data: RequestSidePanelData = panel, reader?: Reader) =>
  visible(sidePanel(render(request, data, reader)));

const ref = (requestNumber: number, title: string, status: RequestRef["status"], day: string): RequestRef => ({
  id: `request-${requestNumber}`,
  requestNumber,
  title,
  status,
  createdAt: `2026-${day}T09:00:00.000Z`,
});
const original = ref(2, "Payments fail", "closed", "10-02");
const followUps = [
  ref(8, "Retry the payment", "open", "10-21"),
  ref(9, "Keep the basket", "in_progress", "10-22"),
  ref(10, "Save the card", "open", "10-23"),
  ref(11, "Say why it failed", "open", "10-24"),
  ref(12, "Offer another card", "open", "10-25"),
  ref(13, "Email the receipt", "open", "10-26"),
  ref(14, "Log the failure", "open", "10-27"),
];
const lineage: RequestSidePanelData = { ...panel, followUpOf: original, followUps };

describe("the side panel's order (#689)", () => {
  it("reads This Request and its values, the tree, then the Requester's card and their other Requests", () => {
    const shown = read(open, lineage);
    const order = [
      "This Request",
      "Priority",
      "Assignee",
      "Project",
      "Labels",
      "Payments fail",
      "LAN-7 This Request",
      "Retry the payment",
      "Robin Requester",
      "Their other Requests",
      "Saved cards vanish",
    ].map((words) => shown.indexOf(words));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("has no Status, Submitted or due tag, and no email", () => {
    const markup = sidePanel(render(at("measuring")));
    expect(visible(markup)).not.toMatch(/Status|Submitted|Measuring|Overdue|Due in/);
    expect(markup).not.toContain("data-due");
    expect(markup).not.toContain("@");
  });

  it("says each empty value in words", () => {
    const shown = read(open);
    expect(shown).toMatch(/Priority No priority/);
    expect(shown).toMatch(/Assignee No one yet/);
    expect(shown).toMatch(/Project No Project/);
    expect(shown).toMatch(/Labels None/);
  });

  it("shows each value as its glyph and text, labels as their names without chips", () => {
    const request = {
      ...at("in_progress"),
      priority: "high",
      projectId: "project-1",
      projectName: "Checkout",
      labelKeys: ["bug", "improvement"],
    } as RequestDetail;
    const markup = sidePanel(render(request));
    const shown = visible(markup);
    expect(shown).toMatch(/Priority High/);
    expect(shown).toMatch(/Assignee Dev Designer/);
    expect(shown).toMatch(/Project Checkout/);
    expect(shown).toMatch(/Labels Bug Improvement/);
    expect(markup).not.toContain("data-label-tag");
  });

  it("makes Priority a menu while Open for whoever can change it, and text after pickup or for a Viewer (B33)", () => {
    const priority = (markup: string) => /<button[^>]*aria-label="Priority: [^"]*"/.test(sidePanel(markup));
    const requester = { userId: "user_robin" };
    expect(priority(render(open, panel, requester))).toBe(true);
    expect(priority(render(open, panel, { role: "admin", userId: "user_admin" }))).toBe(true);
    expect(priority(render(at("in_progress"), panel, requester))).toBe(false);
    expect(priority(render(open, panel, { role: "viewer", userId: "user_vera" }))).toBe(false);
    expect(read(open, panel, { role: "viewer", userId: "user_vera" })).toMatch(/Priority No priority/);
  });
});

describe("the follow-up tree (#714 decision 6)", () => {
  /** The tree's group: its rows as a person reads them, and whether each is a link. */
  const tree = (data: RequestSidePanelData) => {
    const markup = sidePanel(render(open, data));
    const start = markup.indexOf('aria-label="Follow-ups"');
    if (start < 0) return null;
    const group = markup.slice(markup.lastIndexOf("<", start));
    return [...group.matchAll(/<(a|p)\s([^>]*data-tree-row[^>]*)>([\s\S]*?)<\/\1>/g)].map(
      ([, tag, attributes, content]) => ({
        row: visible(content),
        link: tag === "a",
        current: attributes.includes('aria-current="page"'),
        indent: /data-tree-row="(\d)"/.exec(attributes)![1],
      }),
    );
  };

  it("lists the Original Request, This Request (current, not a link), then every direct follow-up beneath it", () => {
    const rows = tree(lineage)!;
    expect(rows[0]).toEqual({ row: "Payments fail LAN-2 Closed 2 Oct 2026", link: true, current: false, indent: "0" });
    expect(rows[1]).toEqual({ row: "LAN-7 This Request", link: false, current: true, indent: "1" });
    expect(rows.slice(2).map(({ row }) => row)).toEqual([
      "Retry the payment LAN-8 Open 21 Oct 2026",
      "Keep the basket LAN-9 In progress 22 Oct 2026",
      "Save the card LAN-10 Open 23 Oct 2026",
      "Say why it failed LAN-11 Open 24 Oct 2026",
      "Offer another card LAN-12 Open 25 Oct 2026",
      "Email the receipt LAN-13 Open 26 Oct 2026",
      "Log the failure LAN-14 Open 27 Oct 2026",
    ]);
    expect(new Set(rows.slice(2).map(({ indent, link }) => `${indent} ${link}`))).toEqual(new Set(["2 true"]));
  });

  it("starts at This Request when it follows up nothing, and has no visible heading", () => {
    const rows = tree({ ...panel, followUps: followUps.slice(0, 1) })!;
    expect(rows.map(({ row, indent }) => `${indent} ${row}`)).toEqual([
      "0 LAN-7 This Request",
      "1 Retry the payment LAN-8 Open 21 Oct 2026",
    ]);
    expect(read(open, { ...panel, followUps: followUps.slice(0, 1) })).not.toContain("Follow-ups");
  });

  it("is not drawn when the Request has no follow-ups and follows up nothing", () => {
    expect(tree({ ...panel, followUps: [] })).toBeNull();
  });
});

describe("the Requester's card and their other Requests (#689, #698)", () => {
  it("names the Requester, their profile label and the day they asked", () => {
    expect(read(open)).toMatch(/Robin Requester PM Requested 20 Oct 2026/);
  });

  it("says who filed it when it was handed over to someone else", () => {
    const handedOver = {
      ...at("measuring"),
      releaseState: { ...at("measuring").releaseState!, ownerId: "user_mina" },
    } as RequestDetail;
    const shown = read(handedOver, {
      ...panel,
      requester: { name: "Mina Member", label: "Developer", former: false },
    });
    // Exactly the handover line: the profile label belongs to the line it replaces (spec #715).
    expect(shown).toMatch(/Mina Member Filed by Robin Requester, 20 Oct 2026/);
    expect(shown).not.toContain("Developer");
    expect(shown).not.toContain("Requested");
  });

  it("says Former member for someone who left", () => {
    const former = { ...panel, requester: { name: "Former member", label: null, former: true } };
    expect(read(open, former)).toMatch(/Former member Requested 20 Oct 2026/);
  });

  it("lists their other Requests, or says it is their first", () => {
    expect(read(open)).toMatch(/Their other Requests Saved cards vanish LAN-3 In progress/);
    const first = read(open, { ...panel, others: [] });
    expect(first).toContain("First Request from Robin");
    expect(first).not.toContain("Their other Requests");
  });

  it("never lists a follow-up outside the tree", () => {
    const shown = read(open, { ...lineage, others: [] });
    expect(shown.match(/Retry the payment/g)).toHaveLength(1);
    expect(text(render(open, lineage)).match(/Retry the payment/g)).toHaveLength(1);
  });
});
