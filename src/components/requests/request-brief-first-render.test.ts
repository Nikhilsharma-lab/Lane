import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastStackProvider } from "@/components/arc/toast-stack/toast-stack";
import { AppProviders } from "@/test/app-providers";
import type { RequestSidePanelData } from "@/lib/data/request-side-panel";
import type { RequestComment, RequestDetail } from "./detail-view";

// Spec #715 (#719): the reading column's brief in the server's first render: the meta line under the title, no Alert,
// the Goal in one shape (with the Result beside it once Closed), the PRD by its domain, and Iterations in one line.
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
import { READER, at, closed, needsGoal, needsPrd, open, panel, text, visible } from "./request-page-bar-fixtures";

type Reader = { role?: "admin" | "member" | "viewer"; peek?: boolean; userId?: string };
const render = (
  request: RequestDetail,
  { role = "member", peek = false, userId = READER }: Reader = {},
  sidePanel: RequestSidePanelData = panel,
  comments: RequestComment[] = [],
) =>
  renderToStaticMarkup(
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
          currentUserId: userId,
          viewerName: "Reader",
          isAdmin: role === "admin",
          readOnly: role === "viewer",
          sidePanel,
          peekStrip: peek ? () => createElement("span", null, "LAN-7") : undefined,
        }),
      ),
    ),
  );

/** The whole element whose opening tag holds `mark`, its nested elements of the same tag counted. */
const element = (markup: string, mark: string) => {
  const at = markup.indexOf(mark);
  if (at < 0) return "";
  const start = markup.lastIndexOf("<", at);
  const tag = /^<(\w+)/.exec(markup.slice(start))![1];
  const tags = new RegExp(`<${tag}[\\s>]|</${tag}>`, "g");
  tags.lastIndex = start;
  let depth = 0;
  for (let found = tags.exec(markup); found; found = tags.exec(markup)) {
    depth += found[0].startsWith("</") ? -1 : 1;
    if (depth === 0) return markup.slice(start, found.index + found[0].length);
  }
  return "";
};
/** The line under the title as a person reads it where the panel is docked: each part's words, in order. */
const metaLine = (markup: string) => {
  const line = element(markup, "data-detail-meta-line");
  return [...line.matchAll(/data-detail-meta="[\w-]+"/g)].map(([mark]) => visible(element(line, mark))).join(" · ");
};
/** Below the dock: the Status and Priority controls that lead the meta line. */
const metaControls = (markup: string) => element(element(markup, "data-detail-meta-line"), "data-detail-meta-controls");
const comment = (id: string): RequestComment => ({ id, body: "Seen on iOS", createdAt: new Date(), authorName: "Ana" });

afterEach(() => vi.useRealTimers());

describe("the meta line under the title (#719)", () => {
  it("says the stage, and the comment count only when there are comments", () => {
    expect(metaLine(render(open))).toBe("Open");
    expect(metaLine(render(open, {}, panel, [comment("c1")]))).toBe("Open · 1 comment");
    expect(metaLine(render(at("in_progress"), {}, panel, [comment("c1"), comment("c2")]))).toBe(
      "In progress · 2 comments",
    );
    expect(metaLine(render(at("done")))).toBe("Done");
    expect(metaLine(render(closed))).toBe("Closed without a result");
  });

  it("counts a Measuring Request down to its result's due day, and says when it is overdue", () => {
    // The fixture's result is due on 1 November 2026.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-29T09:00:00Z") });
    expect(metaLine(render(at("measuring")))).toBe("Measuring until 1 Nov · due in 3 days");
    vi.setSystemTime(new Date("2026-11-01T09:00:00Z"));
    expect(metaLine(render(at("measuring")))).toBe("Measuring until 1 Nov · due today");
    vi.setSystemTime(new Date("2026-11-03T09:00:00Z"));
    const overdue = render(at("measuring"), { peek: true });
    expect(metaLine(overdue)).toBe("Measuring until 1 Nov · overdue 2 days");
    // Below the dock the same words follow the Status control.
    expect(visible(metaControls(overdue))).toMatch(/^Measuring until 1 Nov · overdue 2 days/);
  });

  it("names the Original Request of a follow-up, as a link, on the page and in the preview", () => {
    const followUp = {
      ...panel,
      followUpOf: { id: "request-0", requestNumber: 2, title: "Payments fail", status: "closed" as const },
    };
    for (const peek of [false, true]) {
      const markup = render(open, { peek }, followUp, [comment("c1")]);
      expect(metaLine(markup)).toBe("Open · 1 comment · Follow-up of LAN-2 Payments fail");
      expect(element(markup, 'data-detail-meta="follow-up"')).toMatch(/^<a[^>]*href="\/requests\/request-0"/);
    }
  });

  it("leads with Status and Priority below the dock, editable for whoever could edit them in the state line", () => {
    const controls = metaControls(render(open));
    expect(controls).toMatch(/role="group"/);
    expect(controls).toMatch(/aria-label="Properties: Open, No priority"/);
    // The Member may pick it up from Status, and the Requester may set its priority.
    expect(controls).toMatch(/<button[^>]*aria-haspopup="menu"[^>]*>[\s\S]*Open/);
    expect(controls).not.toContain('aria-label="Priority: No priority"');
    expect(metaControls(render(open, { userId: "user_robin" }))).toMatch(
      /<button[^>]*aria-label="Priority: No priority"/,
    );
    // A Viewer reads both as text.
    expect(metaControls(render(open, { role: "viewer" }))).not.toMatch(/<button/);
  });

  it("replaces the state line's Conversation (n) jump", () => {
    const markup = render(open, {}, panel, [comment("c1")]);
    expect(text(markup)).not.toContain("Conversation (1)");
    expect(element(markup, 'data-detail-meta="comments"')).toMatch(/^<a[^>]*href="#conversation"/);
  });
});

describe("a pickup that waits (#719, #591)", () => {
  it("draws no Can’t pick up yet Alert: the bar and the PRD or Goal section say it", () => {
    for (const request of [needsPrd, needsGoal])
      for (const reader of [{}, { userId: "user_robin" }, { role: "admin" as const }, { peek: true }]) {
        const markup = render(request, reader);
        expect(markup).not.toContain('role="alert"');
        expect(text(markup)).not.toContain("Can’t pick up yet");
      }
  });
});
