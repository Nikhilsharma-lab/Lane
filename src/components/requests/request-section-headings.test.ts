import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ToastStackProvider } from "@/components/arc/toast-stack/toast-stack";
import { AppProviders } from "@/test/app-providers";
import type { RequestDetail } from "./detail-view";

// #697 (R3): every section heading in the reading column takes the one section heading style, on the page (h2) and
// in the preview (h3). Their computed size and weight are checked in e2e/request-section-headings.spec.ts.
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
vi.mock("@/app/(app)/requests/[id]/prd-actions", () => ({ setRequestPrdLink: vi.fn() }));
vi.mock("@/app/(app)/intake/attachment-actions", () => ({
  prepareAttachmentUpload: vi.fn(),
  finalizeAttachmentUpload: vi.fn(),
  discardAttachmentUpload: vi.fn(),
}));

import { RequestDetailPane } from "./request-detail-pane";
import { PreviewHeadings } from "./section-heading";

const READER = "user_reader";
const base = {
  id: "request-1",
  requestNumber: 7,
  priority: "none",
  title: "Invoices are hard to find",
  description: "Customers can't find where to download their invoices.",
  affectedPeople: null,
  desiredChange: null,
  observedEvidence: null,
  uncertainty: null,
  usefulLink: "https://www.figma.com/design/abc/Invoices",
  prdUrl: null,
  reframedProblem: null,
  extractedSolution: null,
  classification: "problem",
  status: "open",
  assignedTo: null,
  createdBy: READER,
  createdAt: new Date("2026-10-20T10:00:00Z"),
  creatorName: "Robin",
  assigneeName: null,
  agreementRevision: 1,
  reviewerOutline: [],
  answeredReviews: null,
};
const primary = { key: "conversion", name: "", unit: "percent", current: 62, target: 80, noBaseline: false, check: "" };
const measurement = {
  audience: "all",
  audienceName: "",
  platform: "all",
  platformName: "",
  windowDays: 30,
  exactDates: false,
  startDate: "",
  endDate: "",
};
const GOALS = {
  "a metric goal": {
    kind: "metric",
    metric: "Signup completion",
    baseline: null,
    target: 70,
    unit: "%",
    source: "Signup funnel",
    reviewAfterDays: 30,
  },
  "a measurement plan": { kind: "measurement", version: 4, primary, measurement, guardrails: [] },
};
const file = { id: "file-1", fileName: "Flow.png", mimeType: "image/png", sizeBytes: 2048, uploadedAt: null };

const pane = (request: object) =>
  createElement(RequestDetailPane, {
    request: request as RequestDetail,
    comments: [],
    attachments: [file],
    returnHref: "/",
    orgId: "org_test",
    currentUserId: READER,
    viewerName: "Robin",
    isAdmin: false,
    readOnly: false,
  });
const render = (request: object, preview = false) =>
  renderToStaticMarkup(
    createElement(
      ToastStackProvider,
      null,
      createElement(AppProviders, null, preview ? createElement(PreviewHeadings, null, pane(request)) : pane(request)),
    ),
  );

/** The reading column's headings at one level: each one's text and class. */
function headings(markup: string, tag: "h2" | "h3") {
  const column = markup.slice(markup.indexOf("data-detail-main"), markup.indexOf('aria-label="Details"'));
  return [...column.matchAll(new RegExp(`<${tag}\\b([^>]*)>([\\s\\S]*?)</${tag}>`, "g"))].map(
    ([, attributes, inner]) => ({
      name: inner.replace(/<[^>]+>/g, "").trim(),
      className: attributes.match(/class="([^"]*)"/)?.[1] ?? "",
    }),
  );
}

describe("the reading column's section headings", () => {
  it.each(Object.entries(GOALS))("take one style on a Request with %s", (_, expectedImpact) => {
    for (const [tag, preview] of [
      ["h2", false],
      ["h3", true],
    ] as const) {
      const found = headings(render({ ...base, expectedImpact }, preview), tag);
      expect(found.map(({ name }) => name)).toEqual(
        expect.arrayContaining([
          "Problem to solve",
          "Goal",
          "PRD or brief",
          "Reviewers",
          "Activity",
          "Files",
          "Design",
        ]),
      );
      expect(found.find(({ name }) => name === "Files")?.className).not.toBe("");
      expect(new Set(found.map(({ className }) => className)).size, JSON.stringify(found)).toBe(1);
    }
  });

  it("take one style on a Request with No measurable impact", () => {
    const found = headings(render({ ...base, expectedImpact: null, noMeasurableImpactReason: "A copy change" }), "h2");
    expect(found.map(({ name }) => name)).toContain("No measurable impact");
    expect(new Set(found.map(({ className }) => className)).size, JSON.stringify(found)).toBe(1);
  });
});
