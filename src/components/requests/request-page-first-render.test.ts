import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ToastStackProvider } from "@/components/arc/toast-stack/toast-stack";
import { AppProviders } from "@/test/app-providers";
import { journeyActions, journeyFactsOf, journeyStatus } from "@/lib/request-journey";
import { journeyOutline } from "./request-timeline-model-outline";
import type { RequestDetail } from "./detail-view";

// #295: what the Request page draws before the Journey's, the Reviewers' and the Iterations' reads arrive. Those reads
// take longer, so the first render holds their shape and Conversation does not move.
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
  createdBy: "user_reader",
  createdAt: new Date("2026-10-20T10:00:00Z"),
  creatorName: "Robin",
  assigneeName: null,
  agreementRevision: 1,
  reviewerOutline: [],
} as unknown as RequestDetail;
const inProgress = { ...open, status: "in_progress", assignedTo: "user_dev", assigneeName: "Dev" } as RequestDetail;

/** The outline arrives with the Request, drawn on the server for its reader (loadRequestDetail); here, for the reader below. */
function withOutline(request: RequestDetail, reader: { readOnly?: boolean; isGuest?: boolean }): RequestDetail {
  const facts = {
    ...journeyFactsOf(request),
    createdBy: request.createdBy,
    takenOnBy: request.takenOnBy ?? null,
    noMeasurableImpactReason: request.noMeasurableImpactReason ?? null,
  };
  const role = reader.readOnly ? "viewer" : reader.isGuest ? "guest" : "member";
  return {
    ...request,
    journeyOutline: journeyOutline({
      journey: journeyStatus(facts),
      workStatus: request.status,
      isGuest: !!reader.isGuest,
      readOnly: !!reader.readOnly,
      requestedBy: request.creatorName!,
      requestedAt: request.createdAt.toISOString(),
      assigneeName: request.assigneeName,
      audience: "Everyone this Request is for",
      hasAgreedResult: false,
      noMeasurableImpact: Boolean(request.noMeasurableImpactReason),
      releaseState: null,
      closure: null,
      actions: journeyActions(
        facts,
        { id: "user_reader", role, active: true },
        { requesterName: "Robin", requesterActive: true },
        new Date(),
      ),
    }),
  };
}

const render = (request: RequestDetail, reader: { readOnly?: boolean; isGuest?: boolean; peek?: boolean } = {}) =>
  renderToStaticMarkup(
    createElement(
      ToastStackProvider,
      null,
      createElement(
        AppProviders,
        null,
        createElement(RequestDetailPane, {
          request: withOutline(request, reader),
          comments: [],
          attachments: [],
          returnHref: "/",
          orgId: "org_test",
          isGuest: reader.isGuest ?? false,
          currentUserId: "user_reader",
          viewerName: "Robin",
          isAdmin: false,
          readOnly: reader.readOnly ?? false,
          peekStrip: reader.peek ? () => createElement("span", null, "LAN-7") : undefined,
        }),
      ),
    ),
  );
const section = (markup: string, id: string) =>
  markup.match(new RegExp(`<section id="${id}"[\\s\\S]*?</section>`))?.[0] ?? "";
/** The Journey's section, up to the end of its steps (the reviewers' section nests inside it). */
const journey = (markup: string) =>
  markup.slice(
    markup.indexOf('<section id="journey"'),
    markup.indexOf("</ol>", markup.indexOf('<section id="journey"')),
  );
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("the Request page before its reads arrive (#295)", () => {
  it("opens the peek on Overview with four labelled panels, retaining inactive form content", () => {
    const markup = render(open, { peek: true });
    expect(markup.match(/role="tab"/g)).toHaveLength(4);
    expect(markup.match(/role="tabpanel"/g)).toHaveLength(4);
    expect(markup).toMatch(/role="tab"[^>]*aria-selected="true"[^>]*>[\s\S]*?Overview/);
    expect(markup).toMatch(/<[^>]+(?=[^>]*data-pane-section="conversation")(?=[^>]*hidden="")[^>]*>/);
    expect(markup).toContain('aria-label="Comment"');
    expect(markup).toContain('id="journey"');
    expect(render(open)).not.toContain('role="tablist"');
  });
  it("draws the Journey's five steps from the Request, who asked and when, and what is next", () => {
    const shown = journey(render(open));
    expect(text(shown)).toMatch(/Open .*In progress .*Done .*Measuring .*Closed/);
    // The day is a moment (#261): the zone-free day on the server, swapped for the viewer's once in the browser.
    expect(text(shown)).toMatch(/Requested by Robin on 20 Oct( 2026)? \./);
    expect(shown).toMatch(/<time dateTime="2026-10-20T10:00:00.000Z"[^>]*>20 Oct( 2026)?<\/time>/);
    expect(text(shown)).toContain("Waiting for someone to pick this up. Reviews are optional and never block pickup.");
    expect(shown).toMatch(/<li[^>]*data-state="current"[^>]*aria-current="step"[^>]*>[\s\S]*?Open/);
    // Screen readers still hear that it is loading; the Requester's name is held until it arrives.
    expect(shown).toMatch(/role="status"[^>]*>Loading journey…/);
    expect(shown).toMatch(/Requester: <span[^>]*data-pending/);
  });

  it('holds a follow-up\'s "Follow-up of" line above the steps until its code and title arrive', () => {
    const above = (markup: string) =>
      markup.slice(
        markup.indexOf('<section id="journey"'),
        markup.indexOf("<ol", markup.indexOf('<section id="journey"')),
      );
    expect(above(render({ ...open, followUpOf: "request-0" } as RequestDetail))).toContain("data-pending");
    expect(above(render(open))).not.toMatch(/<p[^>]*data-pending/);
  });

  it("starts the Reviewers in the Open step straight away, holding the Optional line and Add reviewer's height", () => {
    const reviewers = section(render(open), "reviewers");
    expect(text(reviewers)).toContain("Optional. People who should look at this before work starts.");
    expect(text(reviewers)).toContain("Loading reviewers…");
    expect(reviewers).toMatch(/data-holds-button/);
    // Each saved reviewer's row is held, with its Remove button for the Request's creator and a line for a concern's reason.
    const reviewerOutline = [
      { note: false, concern: true, mine: false },
      { note: false, concern: false, mine: false },
    ];
    const twoReviewers = section(render({ ...open, reviewerOutline } as RequestDetail), "reviewers");
    expect(twoReviewers.match(/<li[^>]*data-pending/g)).toHaveLength(2);
    expect(twoReviewers.match(/data-held-button/g)).toHaveLength(2);
    expect(twoReviewers.match(/data-held-line/g)).toHaveLength(1);
    // Someone else's Request: no Remove, so only the reader's own review holds its Looks good and Raise a concern.
    const othersRequest = {
      ...open,
      createdBy: "user_someone",
      reviewerOutline: [
        { note: true, concern: false, mine: true },
        { note: false, concern: false, mine: false },
      ],
    } as RequestDetail;
    const asked = section(render(othersRequest), "reviewers");
    expect(asked.match(/data-held-button/g)).toHaveLength(1);
    expect(asked.match(/data-held-line/g)).toHaveLength(1);
    // A Viewer can't add anyone, so no button's height is held.
    expect(section(render(open, { readOnly: true }), "reviewers")).not.toMatch(/data-holds-button/);
  });

  it("holds a row of buttons on the current step for a Member, and none for a Viewer", () => {
    expect(journey(render(inProgress))).toMatch(/aria-current="step"[\s\S]*data-pending="actions"/);
    expect(text(journey(render(inProgress)))).toContain("Dev is working on this. Mark Done when the work is finished.");
    expect(journey(render(inProgress, { readOnly: true }))).not.toContain('data-pending="actions"');
  });

  it("holds the Iterations at the height of their empty state, with room for Link a Request", () => {
    const iterations = section(render(open), "iterations");
    // #279 (story 69): shaped like the section: its heading, then placeholder lines where its words will be.
    expect(iterations).toMatch(/<h\d[^>]*>Iterations of this problem</);
    expect(iterations).toMatch(/role="status" aria-label="Loading Iterations" aria-busy="true"/);
    expect(iterations).not.toContain("Loading Iterations…");
    expect(iterations).toMatch(
      /aria-hidden="true"[^>]*>No other Request is linked as Same problem yet. Link Requests that tackle the same problem to see each attempt and its result together.</,
    );
    expect(iterations).toMatch(/data-holds-button/);
    // A Viewer sees the section only when the Request is linked, which is rare: nothing is held for them.
    expect(section(render(open, { readOnly: true }), "iterations")).toBe("");
  });
});
