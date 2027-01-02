import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ToastStackProvider } from "@/components/arc/toast-stack/toast-stack";
import { AppProviders } from "@/test/app-providers";
import type { RequestDetail } from "./detail-view";

// #532 (#496): the Request page's "PRD or brief" section, under the goal summary, as each reader sees it.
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

const READER = "user_reader";
const metric = {
  kind: "metric",
  metric: "Signup completion",
  baseline: null,
  target: 70,
  unit: "%",
  source: "Signup funnel",
  reviewAfterDays: 30,
};
const open = {
  id: "request-1",
  requestNumber: 7,
  priority: "none",
  title: "Invoices are hard to find",
  description: "Customers can't find where to download their invoices.",
  affectedPeople: null,
  desiredChange: null,
  observedEvidence: null,
  uncertainty: null,
  usefulLink: null,
  prdUrl: null,
  expectedImpact: metric,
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
} as unknown as RequestDetail;
const LINK = "https://docs.google.com/document/d/invoices-prd";
const someoneElses = { ...open, createdBy: "user_someone" } as RequestDetail;
const pickedUp = { ...open, status: "in_progress", assignedTo: "user_dev", assigneeName: "Dev" } as RequestDetail;

const render = (request: RequestDetail, reader: { isAdmin?: boolean; readOnly?: boolean } = {}) =>
  renderToStaticMarkup(
    createElement(
      ToastStackProvider,
      null,
      createElement(
        AppProviders,
        null,
        createElement(RequestDetailPane, {
          request,
          comments: [],
          attachments: [],
          returnHref: "/",
          orgId: "org_test",
          currentUserId: READER,
          viewerName: "Robin",
          isAdmin: reader.isAdmin ?? false,
          readOnly: reader.readOnly ?? false,
        }),
      ),
    ),
  );
const prdSection = (markup: string) => markup.match(/<section id="prd"[\s\S]*?<\/section>/)?.[0] ?? null;
const text = (markup: string | null) => (markup ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("the Request page's PRD or brief section", () => {
  it("sits under the goal summary and shows the link with its domain", () => {
    const markup = render({ ...someoneElses, prdUrl: LINK } as RequestDetail);
    const shown = prdSection(markup);
    expect(markup.indexOf('id="prd"')).toBeGreaterThan(markup.indexOf('id="expected-impact"'));
    expect(text(shown)).toContain("PRD or brief");
    expect(text(shown)).toContain("docs.google.com");
    expect(shown).toContain(`href="${LINK}"`);
    expect(text(shown)).not.toContain("Needed before this can be picked up.");
  });

  it("shows the link by its domain only, the whole address in its name and its tooltip (#719)", () => {
    const shown = prdSection(render({ ...someoneElses, prdUrl: LINK } as RequestDetail)) ?? "";
    const link = shown.match(/<a[^>]*href="https:[^"]*"[^>]*>[\s\S]*?<\/a>/)?.[0] ?? "";
    // It shows the domain; the address is not drawn beside it. Its name is the whole address.
    expect(text(link).trim()).toBe("docs.google.com");
    expect(link).toMatch(new RegExp(`aria-label="${LINK} \\(opens in a new tab\\)"`));
    expect(text(shown)).not.toContain(LINK);
    // It is the trigger of Arc's Tooltip, which holds the address and draws in the browser on hover or focus.
    expect(link).toMatch(/^<a[^>]*data-state="closed"/);
  });

  it("asks the Requester for one on an Open, measured Request without one, with the button", () => {
    const shown = text(prdSection(render(open)));
    expect(shown).toContain("Needed before this can be picked up.");
    expect(shown).toContain("Add PRD or brief");
  });

  it("gives an Admin the button on anyone's Request, and another Member or a Viewer none", () => {
    expect(text(prdSection(render(someoneElses, { isAdmin: true })))).toContain("Add PRD or brief");
    for (const reader of [{}, { readOnly: true }]) {
      const shown = text(prdSection(render(someoneElses, reader)));
      expect(shown).toContain("Needed before this can be picked up.");
      expect(shown).not.toContain("Add PRD or brief");
    }
  });

  it("shows no section on a Request picked up without one, and the link without the button on one picked up with one", () => {
    expect(prdSection(render(pickedUp, { isAdmin: true }))).toBeNull();
    const shown = text(prdSection(render({ ...pickedUp, prdUrl: LINK } as RequestDetail, { isAdmin: true })));
    expect(shown).toContain("docs.google.com");
    expect(shown).not.toContain("Add PRD or brief");
  });

  it("shows a PRD file by its name, with its download, and keeps it shown once picked up (#533)", () => {
    const prdFile = { id: "file-1", fileName: "Invoices PRD.pdf", sizeBytes: 2 * 1024 * 1024 };
    const shown = prdSection(render({ ...someoneElses, prdAttachmentId: "file-1", prdFile } as RequestDetail));
    expect(text(shown)).toContain("Invoices PRD.pdf");
    expect(shown).toContain('aria-label="Download Invoices PRD.pdf"');
    expect(text(shown)).not.toContain("Needed before this can be picked up.");
    const locked = prdSection(
      render({ ...pickedUp, prdAttachmentId: "file-1", prdFile } as RequestDetail, { isAdmin: true }),
    );
    expect(text(locked)).toContain("Invoices PRD.pdf");
    expect(locked).toContain('aria-label="Download Invoices PRD.pdf"');
    expect(text(locked)).not.toContain("Add PRD or brief");
  });

  it("gives the Requester and an Admin Remove on the PRD's row and calls the button Change once one is set", () => {
    const prdFile = { id: "file-1", fileName: "Invoices PRD.pdf", sizeBytes: 2 * 1024 * 1024 };
    const withFile = { prdAttachmentId: "file-1", prdFile };
    for (const [request, reader] of [
      [{ ...open, prdUrl: LINK }, {}],
      [{ ...someoneElses, prdUrl: LINK }, { isAdmin: true }],
      [{ ...open, ...withFile }, {}],
    ] as const) {
      const shown = prdSection(render(request as RequestDetail, reader));
      expect(shown).toContain('aria-label="Remove PRD or brief"');
      expect(text(shown)).toContain("Change PRD or brief");
      expect(text(shown)).not.toContain("Add PRD or brief");
    }
    // A file keeps its download beside Remove.
    expect(prdSection(render({ ...open, ...withFile } as RequestDetail))).toContain(
      'aria-label="Download Invoices PRD.pdf"',
    );
  });

  it("gives no Remove to another Member, a Viewer, or anyone once the Request is picked up", () => {
    for (const reader of [{}, { readOnly: true }]) {
      expect(prdSection(render({ ...someoneElses, prdUrl: LINK } as RequestDetail, reader))).not.toContain(
        "Remove PRD or brief",
      );
    }
    expect(prdSection(render({ ...pickedUp, prdUrl: LINK } as RequestDetail, { isAdmin: true }))).not.toContain(
      "Remove PRD or brief",
    );
    // Nothing to remove yet.
    expect(prdSection(render(open))).not.toContain("Remove PRD or brief");
  });

  it("shows no section on an Open Request with No measurable impact and no PRD", () => {
    const none = { ...open, expectedImpact: null, noMeasurableImpactReason: "A copy change" } as RequestDetail;
    expect(prdSection(render(none))).toBeNull();
  });

  it("asks for one only from the saved goal, as the list badge and pickup do, not from an unsaved draft", () => {
    const primary = { key: "conversion", name: "", unit: "percent", current: null, target: 80, noBaseline: false };
    const measurement = {
      audience: "all",
      platform: "all",
      windowDays: 30,
      exactDates: false,
      startDate: "",
      endDate: "",
    };
    const draft = { kind: "measurement", version: 2, primary, measurement, guardrails: [] };
    const unsaved = { ...open, expectedImpact: null, measurementDraft: draft } as unknown as RequestDetail;
    expect(prdSection(render(unsaved))).toBeNull();
  });
});
