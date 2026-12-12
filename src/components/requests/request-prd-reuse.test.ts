import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ToastStackProvider } from "@/components/arc/toast-stack/toast-stack";
import { AppProviders } from "@/test/app-providers";
import type { RequestDetail } from "./detail-view";

// #535 (#515): a Follow-up's "PRD or brief" section on its Request page: "Use the PRD from ‹parent title›" for its
// Requester or an Admin, and "Same as ‹parent title›’s PRD" for everyone when its PRD is the parent's.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/requests/follow-up-1",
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
vi.mock("@/app/(app)/requests/[id]/prd-reuse-actions", () => ({ copyParentPrd: vi.fn() }));
vi.mock("@/app/(app)/intake/attachment-actions", () => ({
  prepareAttachmentUpload: vi.fn(),
  finalizeAttachmentUpload: vi.fn(),
  discardAttachmentUpload: vi.fn(),
}));

import { PrdField } from "./prd-field";
import { RequestDetailPane } from "./request-detail-pane";

const READER = "user_reader";
const LINK = "https://docs.google.com/document/d/checkout-prd";
const FILE = { fileName: "Checkout PRD.pdf", sizeBytes: 2 * 1024 * 1024 };
const linkParent = { id: "parent-1", title: "Checkout problem", prdUrl: LINK, file: null };
const fileParent = { ...linkParent, prdUrl: null, file: FILE };
const followUp = {
  id: "follow-up-1",
  requestNumber: 8,
  priority: "none",
  title: "Mobile checkout",
  description: "The same fix is needed on mobile checkout.",
  affectedPeople: null,
  desiredChange: null,
  observedEvidence: null,
  uncertainty: null,
  usefulLink: null,
  prdUrl: null,
  prdFile: null,
  parentPrd: linkParent,
  expectedImpact: {
    kind: "metric",
    metric: "Checkout completion",
    baseline: null,
    target: 70,
    unit: "%",
    source: "Checkout funnel",
    reviewAfterDays: 30,
  },
  reframedProblem: null,
  extractedSolution: null,
  classification: "problem",
  status: "open",
  assignedTo: null,
  createdBy: READER,
  takenOnBy: null,
  createdAt: new Date("2026-11-20T10:00:00Z"),
  creatorName: "Robin",
  assigneeName: null,
  agreementRevision: 1,
  reviewerOutline: [],
  answeredReviews: null,
} as unknown as RequestDetail;
const as = (changes: Partial<RequestDetail>) => ({ ...followUp, ...changes }) as RequestDetail;
const someoneElses = as({ createdBy: "user_someone" });
const pickedUp = as({ status: "in_progress", assignedTo: "user_dev", assigneeName: "Dev" });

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
          isGuest: false,
          currentUserId: READER,
          viewerName: "Robin",
          isAdmin: reader.isAdmin ?? false,
          readOnly: reader.readOnly ?? false,
        }),
      ),
    ),
  );
const prdSection = (markup: string) => markup.match(/<section id="prd"[\s\S]*?<\/section>/)?.[0] ?? "";
const text = (markup: string) => markup.replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
const OFFER = "Use the PRD from Checkout problem";
const SAME = "Same as Checkout problem’s PRD";

describe("Use the PRD from ‹parent title›", () => {
  it("is offered beside the PRD button to the Follow-up's Requester, and to an Admin on anyone's", () => {
    for (const [request, reader] of [
      [followUp, {}],
      [someoneElses, { isAdmin: true }],
      [as({ parentPrd: fileParent }), {}],
    ] as const) {
      const shown = text(prdSection(render(request, reader)));
      expect(shown).toContain("Add PRD or brief");
      expect(shown).toContain(OFFER);
    }
  });

  it("isn't offered to another Member or a Viewer", () => {
    for (const reader of [{}, { readOnly: true }])
      expect(text(prdSection(render(someoneElses, reader)))).not.toContain(OFFER);
  });

  it("isn't offered once the Follow-up has a PRD, once it is picked up, or when the parent has none", () => {
    expect(text(prdSection(render(as({ prdUrl: "https://docs.example.test/own" }))))).not.toContain(OFFER);
    expect(text(prdSection(render(pickedUp, { isAdmin: true })))).not.toContain(OFFER);
    expect(text(prdSection(render(as({ parentPrd: null }))))).not.toContain(OFFER);
  });
});

describe("Same as ‹parent title›’s PRD", () => {
  it("shows for the same link, linking to the parent, for every reader, Open or picked up", () => {
    for (const [request, reader] of [
      [as({ prdUrl: LINK }), {}],
      [as({ prdUrl: LINK, createdBy: "user_someone" }), { readOnly: true }],
      [as({ prdUrl: LINK, status: "in_progress" }), {}],
    ] as const) {
      const shown = prdSection(render(request, reader));
      expect(text(shown)).toContain(SAME);
      expect(shown).toMatch(/<a [^>]*href="\/requests\/parent-1"[^>]*>Checkout problem<\/a>/);
    }
  });

  it("shows for a file with the same name and size, not for a different size or name", () => {
    const file = (changes: Partial<typeof FILE>) =>
      as({ parentPrd: fileParent, prdAttachmentId: "copy-1", prdFile: { id: "copy-1", ...FILE, ...changes } });
    expect(text(prdSection(render(file({}))))).toContain(SAME);
    expect(text(prdSection(render(file({ sizeBytes: FILE.sizeBytes + 1 }))))).not.toContain(SAME);
    expect(text(prdSection(render(file({ fileName: "Mobile PRD.pdf" }))))).not.toContain(SAME);
  });

  it("goes once the PRD is a different document", () => {
    expect(text(prdSection(render(as({ prdUrl: "https://docs.example.test/mobile" }))))).not.toContain("Same as");
  });
});

describe("An Iteration", () => {
  it("gets no offer and no label: it has no parent, only a Same problem link", () => {
    const iteration = as({ parentPrd: null, followUpOf: null });
    expect(text(prdSection(render(iteration)))).not.toContain(OFFER);
    expect(text(prdSection(render(as({ parentPrd: null, prdUrl: LINK }))))).not.toContain("Same as");
  });
});

describe("Edit Request's PRD or brief field", () => {
  const markup = (props: Partial<Parameters<typeof PrdField>[0]>) =>
    renderToStaticMarkup(
      createElement(PrdField, {
        value: "",
        hint: true,
        onChange: vi.fn(),
        onFile: vi.fn(),
        onUseParent: vi.fn(),
        ...props,
      }),
    );
  const field = (props: Partial<Parameters<typeof PrdField>[0]>) => text(markup(props));

  it("offers the parent's PRD beside the PRD button while none is chosen", () => {
    expect(field({ parent: linkParent })).toContain(OFFER);
    expect(field({ parent: linkParent, value: "https://docs.example.test/own" })).not.toContain(OFFER);
    expect(field({ parent: linkParent, fileName: "Mobile PRD.pdf" })).not.toContain(OFFER);
    expect(field({ parent: null })).not.toContain(OFFER);
  });

  it("offers Remove on the PRD's row and calls the button Change once one is chosen, the parent's included", () => {
    for (const props of [
      { value: "https://docs.example.test/own" },
      { fileName: "Mobile PRD.pdf" },
      { parent: linkParent, fromParent: true },
    ]) {
      const shown = field(props);
      expect(shown).toContain("Change PRD or brief");
      expect(shown).not.toContain("Add PRD or brief");
      expect(markup(props)).toContain('aria-label="Remove PRD or brief"');
    }
    expect(field({})).toContain("Add PRD or brief");
    expect(markup({})).not.toContain("Remove PRD or brief");
  });

  it("shows the parent's link or file once chosen, to be copied when the edit saves", () => {
    const link = field({ parent: linkParent, fromParent: true });
    expect(link).toContain("docs.google.com");
    expect(link).not.toContain(OFFER);
    expect(field({ parent: fileParent, fromParent: true })).toContain("Checkout PRD.pdf");
  });
});
