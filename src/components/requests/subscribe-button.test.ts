import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ToastStackProvider } from "@/components/arc/toast-stack/toast-stack";
import { AppProviders } from "@/test/app-providers";
import type { PeekBarSlots, RequestDetail } from "./detail-view";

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
vi.mock("@/app/(app)/requests/[id]/subscription-actions", () => ({ setRequestSubscription: vi.fn() }));

import { RequestDetailPane } from "./request-detail-pane";
import { PeekStrip } from "./request-peek-content";

/** #621: a quiet Subscribe / Unsubscribe in the bar of the Request page and of the preview, for every role. */
const request = (subscribed: boolean) =>
  ({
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
    answeredReviews: null,
    subscribed,
  }) as unknown as RequestDetail;

type Role = "admin" | "member" | "viewer";
const render = (role: Role, subscribed: boolean, preview: boolean) =>
  renderToStaticMarkup(
    createElement(
      ToastStackProvider,
      null,
      createElement(
        AppProviders,
        null,
        createElement(RequestDetailPane, {
          request: request(subscribed),
          comments: [],
          attachments: [],
          returnHref: "/",
          orgId: "org_test",
          currentUserId: "user_reader",
          viewerName: "Robin",
          isAdmin: role === "admin",
          readOnly: role === "viewer",
          ...(preview
            ? { peekStrip: (slots: PeekBarSlots) => createElement(PeekStrip, { ...slots, onOpenFullPage: vi.fn() }) }
            : {}),
        }),
      ),
    ),
  );
const buttons = (html: string) =>
  [...html.matchAll(/<button[^>]*data-subscription=""[^>]*>/g)].map(
    (match) => /aria-label="([^"]*)"/.exec(match[0])?.[1],
  );

describe("the Subscribe button", () => {
  for (const role of ["admin", "member", "viewer"] as const)
    for (const preview of [false, true])
      it(`says what pressing it does for a ${role} on the ${preview ? "preview" : "Request page"}`, () => {
        expect(buttons(render(role, false, preview))).toEqual(["Subscribe"]);
        expect(buttons(render(role, true, preview))).toEqual(["Unsubscribe"]);
      });

  // #718: on the bar's face before More actions, at every width it has room (phones fold it into More actions).
  it("sits in the bar's tools (#631), before More actions, not in the conversation", () => {
    for (const preview of [false, true]) {
      const html = render("member", false, preview);
      const bar = html.match(/<header[^>]*data-slot="page-strip"[\s\S]*?<\/header>/)?.[0];
      expect(buttons(bar ?? "")).toEqual(["Subscribe"]);
      expect(bar!.indexOf('aria-label="Subscribe"')).toBeLessThan(bar!.indexOf('aria-label="More actions"'));
      const conversation = html.match(/<section id="conversation"[\s\S]*?<\/section>/)?.[0];
      expect(conversation).toBeDefined();
      expect(buttons(conversation!)).toEqual([]);
    }
  });
});
