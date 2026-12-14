import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ToastStackProvider } from "@/components/arc/toast-stack/toast-stack";
import { AppProviders } from "@/test/app-providers";
import type { RequestDetail } from "./detail-view";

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

/** #621: a quiet Subscribe / Unsubscribe on the Request page and in the list's preview, for every role. */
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
    takenOnBy: null,
    createdAt: new Date("2026-10-20T10:00:00Z"),
    creatorName: "Robin",
    assigneeName: null,
    agreementRevision: 1,
    answeredReviews: null,
    subscribed,
  }) as unknown as RequestDetail;

type Role = "admin" | "member" | "viewer" | "guest";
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
          isGuest: role === "guest",
          currentUserId: "user_reader",
          viewerName: "Robin",
          isAdmin: role === "admin",
          readOnly: role === "viewer",
          ...(preview ? { peekStrip: () => createElement("div", { "data-peek-strip": "" }) } : {}),
        }),
      ),
    ),
  );
const buttons = (html: string) =>
  [...html.matchAll(/<button[^>]*data-subscription=""[^>]*>([\s\S]*?)<\/button>/g)].map((match) =>
    match[1].replace(/<[^>]+>/g, "").trim(),
  );

describe("the Subscribe button", () => {
  for (const role of ["admin", "member", "viewer", "guest"] as const)
    for (const preview of [false, true])
      it(`says what pressing it does for a ${role} on the ${preview ? "preview" : "Request page"}`, () => {
        expect(buttons(render(role, false, preview))).toEqual(["Subscribe"]);
        expect(buttons(render(role, true, preview))).toEqual(["Unsubscribe"]);
      });

  it("sits in the conversation, where the activity it follows is", () => {
    for (const preview of [false, true]) {
      const conversation = render("member", false, preview).match(/<section id="conversation"[\s\S]*?<\/section>/)?.[0];
      expect(buttons(conversation ?? "")).toEqual(["Subscribe"]);
    }
  });
});
