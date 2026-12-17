import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ToastStackProvider } from "@/components/arc/toast-stack/toast-stack";
import { AppProviders } from "@/test/app-providers";
import type { RequestSidePanelData } from "@/lib/data/request-side-panel";
import type { RequestComment, RequestDetail } from "./detail-view";

// #635: what the Request page's bar, reading column and side panel offer each reader, in the server's first render.
// The islands render for real; only the router and the server actions they import are stand-ins.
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

const READER = "user_reader";
const open = {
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
  createdBy: "user_robin",
  takenOnBy: null,
  createdAt: new Date("2026-10-20T10:00:00Z"),
  creatorName: "Robin Requester",
  assigneeName: null,
  agreementRevision: 1,
  reviewerOutline: [],
} as unknown as RequestDetail;
const release = {
  exposureDate: "2026-10-01",
  audience: "All shoppers",
  evidence: "Rollout log",
  dueDate: "2026-11-01",
  startDate: "2026-10-01",
  windowKind: "relative",
};
const at = (status: "in_progress" | "done" | "measuring", facts: Partial<RequestDetail> = {}): RequestDetail =>
  ({
    ...open,
    status: status === "measuring" ? "done" : status,
    assignedTo: "user_dev",
    assigneeName: "Dev Designer",
    ...(status === "measuring" ? { releaseState: { version: 1, ownerId: "user_robin", release, history: [] } } : {}),
    ...facts,
  }) as RequestDetail;

const panel: RequestSidePanelData = {
  requester: { name: "Robin Requester", label: "PM", guest: false, former: false },
  followUpOf: null,
  followUps: [{ id: "request-2", requestNumber: 8, title: "Retry the payment", status: "open" }],
  others: [{ id: "request-3", requestNumber: 3, title: "Saved cards vanish", status: "in_progress" }],
  assigneeLeft: false,
};

type Reader = { role?: "admin" | "member" | "guest" | "viewer"; peek?: boolean; userId?: string };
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
          isGuest: role === "guest",
          currentUserId: userId,
          viewerName: "Reader",
          isAdmin: role === "admin",
          readOnly: role === "viewer",
          sidePanel,
          peekStrip: peek ? (slots) => createElement("div", { "data-peek-bar": "" }, slots.action) : undefined,
        }),
      ),
    ),
  );
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
/** The page's bar: the page strip, up to the end of its header. */
const bar = (markup: string) => {
  const start = markup.indexOf('data-slot="page-strip"');
  return markup.slice(start, markup.indexOf("</header>", start));
};
const buttons = (markup: string) =>
  [...markup.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map((m) => text(m[1]).trim());

describe("the Request page's bar (#635)", () => {
  it("holds Back to Requests, the one next action and the side panel toggle", () => {
    const shown = bar(render(open));
    expect(shown).toContain('aria-label="Back to Requests"');
    expect(buttons(shown)).toContain("Pick up");
    expect(shown).toMatch(
      /aria-label="Hide details"[^>]*aria-pressed="true"|aria-pressed="true"[^>]*aria-label="Hide details"/,
    );
  });

  it("gives the assignee Mark Done, and anyone else the line saying who it waits on", () => {
    expect(buttons(bar(render(at("in_progress"), { userId: "user_dev" })))).toContain("Mark Done");
    const other = bar(render(at("in_progress")));
    expect(buttons(other)).not.toContain("Mark Done");
    expect(text(other)).toContain("Waiting on Dev Designer to mark it Done");
  });

  it("waits on someone when nobody is assigned, or the assignee has left", () => {
    expect(text(bar(render(at("in_progress", { assignedTo: null, assigneeName: null }))))).toContain(
      "Waiting for someone to mark it Done",
    );
    const left = { ...panel, assigneeLeft: true };
    expect(text(bar(render(at("done"), {}, left)))).toContain("Waiting for someone to record the release");
  });

  it("offers Record release to the assignee once Done, and Close Request to the Requester once Measuring", () => {
    expect(buttons(bar(render(at("done"), { userId: "user_dev" })))).toContain("Record release");
    expect(text(bar(render(at("done"))))).toContain("Waiting on Dev Designer to record the release");
    expect(buttons(bar(render(at("measuring"), { userId: "user_robin" })))).toContain("Close Request");
    expect(text(bar(render(at("measuring"))))).toContain("Waiting on Robin Requester to record the result");
    const former = { ...panel, requester: { name: "Former member", label: null, guest: false, former: true } };
    expect(text(bar(render(at("measuring"), {}, former)))).toContain("Waiting for someone to record the result");
  });

  it("tells a Guest what their Request is waiting for, with no action", () => {
    const guest = (request: RequestDetail) => bar(render(request, { role: "guest" }));
    const waiting = { ...open, guestSubmission: { state: "waiting" } } as unknown as RequestDetail;
    expect(text(guest(waiting))).toContain("Waiting for a Member to take this on");
    expect(text(guest(open))).toContain("Waiting for someone to pick this up");
    expect(text(guest(at("in_progress")))).toContain("Waiting for the work to be marked Done");
    expect(text(guest(at("done")))).toContain("Waiting for the release to be recorded");
    expect(text(guest(at("measuring")))).toContain("Waiting for the result to be recorded");
    expect(buttons(guest(open))).not.toContain("Pick up");
  });

  it("gives a Viewer their line and the comment box, with no action (#661)", () => {
    const markup = render(open, { role: "viewer" });
    expect(text(bar(markup))).toContain("You can read and comment on this Request but not change it.");
    expect(buttons(bar(markup))).not.toContain("Pick up");
    expect(markup).toContain('aria-label="Comment"');
  });
});

describe("the Request page's reading column (#635)", () => {
  it("puts the title, the state line with its Conversation jump, then Problem and Goal, with no tabs", () => {
    const comments = [{ id: "c1", body: "Seen on iOS", createdAt: new Date(), authorName: "Ana" }];
    const markup = render(open, {}, panel, comments);
    expect(markup).not.toContain('role="tab"');
    expect(markup).toMatch(/<h1[^>]*tabindex="-1"[^>]*>Checkout fails on mobile</);
    const jump = markup.match(/<a[^>]*href="#conversation"[^>]*>([\s\S]*?)<\/a>/);
    expect(text(jump?.[1] ?? "").trim()).toBe("Conversation (1)");
    const order = ["<h1", 'id="problem"', 'id="journey"', 'id="conversation"'].map((mark) => markup.indexOf(mark));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("titles the preview with an h2 and shows it in one column, without Back", () => {
    const markup = render(open, { peek: true });
    expect(markup).toMatch(/<h2[^>]*tabindex="-1"[^>]*>Checkout fails on mobile</);
    expect(markup).not.toContain('role="tab"');
    expect(markup).not.toContain('aria-label="Back to Requests"');
    expect(markup).toContain('id="conversation"');
  });
});

describe("the Request side panel (#635)", () => {
  it("holds the Requester's card, the properties, the follow-ups and their other Requests", () => {
    const shown = text(render(open));
    expect(shown).toMatch(/Robin Requester PM/);
    expect(shown).toContain("Status");
    expect(shown).toContain("Follow-ups");
    expect(shown).toMatch(/LAN-8 Retry the payment/);
    expect(shown).toMatch(/LAN-3 Saved cards vanish/);
  });

  it("marks a waiting Guest submission's Guest, and says Former member for someone who left", () => {
    const guest = {
      ...panel,
      requester: { name: "Gus Guest", label: "Developer" as const, guest: true, former: false },
    };
    expect(text(render(open, {}, guest))).toMatch(/Gus Guest Guest/);
    const former = { ...panel, requester: { name: "Former member", label: null, guest: false, former: true } };
    expect(text(render(open, {}, former))).toContain("Former member");
  });

  it("names the Request a follow-up follows up", () => {
    const followUp = {
      ...panel,
      followUps: [],
      followUpOf: { id: "request-0", requestNumber: 2, title: "Payments fail", status: "closed" as const },
    };
    expect(text(render(open, {}, followUp))).toMatch(/Follow-up of LAN-2 Payments fail/);
  });
});
