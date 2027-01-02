import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ToastStackProvider } from "@/components/arc/toast-stack/toast-stack";
import { AppProviders } from "@/test/app-providers";
import { journeyActions, journeyFactsOf, journeyStatus } from "@/lib/request-journey";
import { stepActions } from "./request-timeline-model-step-actions";
import type { RequestDetail } from "./detail-view";

// #295: what the Request page draws before the Journey's, the Reviewers' and the Iterations' reads arrive. Those reads
// take longer, so the first render holds their shape and Activity does not move.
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

/** The step outline arrives with the Request, drawn on the server for its reader (loadRequestDetail); here, for the reader below. */
function withOutline(request: RequestDetail, reader: { readOnly?: boolean }): RequestDetail {
  const facts = {
    ...journeyFactsOf(request),
    createdBy: request.createdBy,
    noMeasurableImpactReason: request.noMeasurableImpactReason ?? null,
  };
  const role = reader.readOnly ? "viewer" : "member";
  return {
    ...request,
    stepOutline: stepActions(
      {
        readOnly: !!reader.readOnly,
        hasAgreedResult: false,
        noMeasurableImpact: Boolean(request.noMeasurableImpactReason),
        actions: journeyActions(
          facts,
          { id: "user_reader", role, active: true },
          { requesterName: "Robin", requesterActive: true },
          new Date(),
        ),
      },
      journeyStatus(facts).status,
    ),
  };
}

const render = (request: RequestDetail, reader: { readOnly?: boolean; peek?: boolean } = {}) =>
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
/** The Activity section and the comment box after it: the column's last part. */
const activity = (markup: string) => markup.slice(markup.lastIndexOf("<", markup.indexOf('data-activity=""')));
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("the Request page before its reads arrive (#295)", () => {
  it("shows the preview as the page's one reading column, with no tabs (#635)", () => {
    for (const markup of [render(open, { peek: true }), render(open)]) {
      expect(markup).not.toContain('role="tab');
      expect(markup).toContain('aria-label="Comment"');
      expect(markup).toContain('id="activity"');
      expect(markup).not.toContain('id="journey"');
      expect(markup).not.toContain('id="conversation"');
    }
  });
  it("draws the Activity stream from the Request itself, holding only the names its read brings (#721)", () => {
    const shown = activity(render(inProgress));
    // The day is a moment (#261): the zone-free day on the server, swapped for the viewer's once in the browser.
    expect(text(shown)).toMatch(/Robin requested this · 20 Oct( 2026)?/);
    expect(shown).toMatch(/<time dateTime="2026-10-20T10:00:00.000Z"[^>]*>20 Oct( 2026)?<\/time>/);
    // No Journey outline: no steps, no next-step copy, no "Requester:" line.
    expect(shown).not.toContain('aria-current="step"');
    expect(text(shown)).not.toMatch(/Waiting for someone to pick this up|Requester:/);
    // Screen readers still hear that it is loading.
    expect(shown).toMatch(/role="status"[^>]*>Loading activity…/);
    // Who voided a release is held until the read brings the name.
    const voided = {
      ...inProgress,
      status: "done",
      releaseState: {
        version: 1,
        ownerId: "user_reader",
        release: null,
        history: [
          {
            operationId: "op",
            fingerprint: "f",
            actorId: "user_dev",
            at: "2026-10-22T10:00:00Z",
            input: { kind: "void", reason: "Never shipped.", neverExposed: true },
            previousRelease: null,
            release: null,
            previousOwnerId: "user_reader",
            ownerId: "user_reader",
            revision: 2,
          },
        ],
      },
    } as unknown as RequestDetail;
    expect(activity(render(voided))).toMatch(/<span[^>]*data-pending=""[^>]*><\/span> voided an incorrect release/);
  });

  it("starts the Reviewers after the PRD straight away, holding Add reviewer's height with no explainer (#719, #721)", () => {
    const reviewers = section(render(open), "reviewers");
    expect(text(reviewers)).not.toContain("Optional. People who should look at this before work starts.");
    // With nobody asked, the loaded list shows only its heading and Add reviewer: the wait is said to screen readers.
    expect(reviewers).toMatch(/role="status" class="sr-only"[^>]*>Loading reviewers…/);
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

  it("holds the step's buttons after the stream for a Member, and none for a Viewer (#295, #721)", () => {
    expect(activity(render(inProgress))).toMatch(/data-pending="actions"/);
    expect(text(activity(render(inProgress)))).not.toContain("Mark Done when the work is finished");
    expect(activity(render(inProgress, { readOnly: true }))).not.toContain('data-pending="actions"');
  });

  it("holds the Iterations at the height of their one-line empty state, with room for Link a Request (#719)", () => {
    const iterations = section(render(open), "iterations");
    // #279 (story 69): shaped like the section. Empty, it is one line: its heading and Link a Request.
    expect(iterations).toMatch(/<h\d[^>]*>Iterations of this problem</);
    expect(iterations).toMatch(/role="status" aria-label="Loading Iterations" aria-busy="true"/);
    expect(iterations).not.toContain("Loading Iterations…");
    expect(text(iterations)).not.toContain("No other Request is linked as Same problem yet.");
    expect(iterations).toMatch(/data-holds-button/);
    // A Viewer sees the section only when the Request is linked, which is rare: nothing is held for them.
    expect(section(render(open, { readOnly: true }), "iterations")).toBe("");
  });
});
