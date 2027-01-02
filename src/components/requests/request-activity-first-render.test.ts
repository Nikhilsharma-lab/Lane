import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastStackProvider } from "@/components/arc/toast-stack/toast-stack";
import { AppProviders } from "@/test/app-providers";
import type { RequestComment, RequestDetail } from "./detail-view";

// Spec #715 (#721): the reading column tells one story. Activity, oldest first: what happened as quiet rows among the
// comments, then the reader's own step, then the comment box. Drawn from the saved Request in the server's first render.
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
import { READER, at, open, panel, release, visible } from "./request-page-bar-fixtures";

type Reader = { role?: "admin" | "member" | "viewer"; userId?: string; peek?: boolean };
const render = (
  request: RequestDetail,
  comments: RequestComment[] = [],
  { role = "member", userId = READER, peek = false }: Reader = {},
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
          sidePanel: panel,
          peekStrip: peek ? () => createElement("span", null, "LAN-7") : undefined,
        }),
      ),
    ),
  );

/** The whole element whose opening tag holds `mark`, its nested elements of the same tag counted. */
const element = (markup: string, mark: string) => {
  const found = markup.indexOf(mark);
  if (found < 0) return "";
  const start = markup.lastIndexOf("<", found);
  const tag = /^<(\w+)/.exec(markup.slice(start))![1];
  const tags = new RegExp(`<${tag}[\\s>]|</${tag}>`, "g");
  tags.lastIndex = start;
  let depth = 0;
  for (let next = tags.exec(markup); next; next = tags.exec(markup)) {
    depth += next[0].startsWith("</") ? -1 : 1;
    if (depth === 0) return markup.slice(start, next.index + next[0].length);
  }
  return "";
};
const activity = (markup: string) => element(markup, 'aria-labelledby="activity-heading"');
/** The stream as a person reads it: each row's words, oldest first. */
const stream = (markup: string) =>
  element(activity(markup), 'aria-label="What happened and what was said"')
    .split(/<li[\s>]/)
    .slice(1)
    .map((row) => visible(`<li ${row}`));
const comment = (id: string, createdAt: string, body: string, authorName = "Ana Analyst"): RequestComment => ({
  id,
  body,
  createdAt: new Date(createdAt),
  authorName,
});
// The fixtures' days are this year's, so planned days and moments read without the year.
beforeEach(() => vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-05T09:00:00Z") }));
afterEach(() => vi.useRealTimers());
/** A moment as the server draws it: the zone-free day (B5). */
const DAY = (day: string) => day;

const pickedUp = at("in_progress", { pickedUpAt: "2026-10-21T09:00:00.000Z" } as Partial<RequestDetail>);
const doneAt = "2026-10-24T09:00:00.000Z";
const releaseEvent = {
  operationId: "op-release",
  fingerprint: "f",
  actorId: "user_dev",
  at: "2026-10-25T09:00:00.000Z",
  input: {
    kind: "release",
    exposureDate: "2026-10-01",
    evidence: "See https://status.example.test/rollout",
    audienceConfirmed: true,
    valueBeforeRelease: { value: 58, unit: "%" },
  },
  previousRelease: null,
  release: { ...release, evidence: "See https://status.example.test/rollout" },
  previousOwnerId: "user_robin",
  ownerId: "user_robin",
  revision: 2,
};
const handover = {
  ...releaseEvent,
  operationId: "op-transfer",
  at: "2026-10-26T09:00:00.000Z",
  actorId: "user_robin",
  input: { kind: "transfer", recipientId: "user_hana", reason: "Robin moved to the payments team." },
  previousRelease: release,
  previousOwnerId: "user_robin",
  ownerId: "user_hana",
  revision: 3,
};
const measuring = at("measuring", {
  pickedUpAt: "2026-10-21T09:00:00.000Z",
  doneAt,
  releaseState: { version: 1, ownerId: "user_hana", release, history: [releaseEvent, handover] },
} as unknown as Partial<RequestDetail>);
const measuredClosure = {
  version: 1,
  kind: "measured",
  actorId: "user_hana",
  ownerId: "user_hana",
  closedAt: "2026-11-02T10:00:00.000Z",
  operationId: "op-close",
  fingerprint: "f",
  expected: { kind: "metric", metric: "Checkout completion", baseline: 58, target: 70, unit: "%" },
  release,
  primary: { kind: "numeric", actual: 61, unit: "%" },
  guardrails: [],
  evidence: "Funnel report for October",
  observedFrom: "2026-10-01",
  observedTo: "2026-10-31",
  revision: 4,
};
const closedWithResult = {
  ...measuring,
  agreementBlocked: true,
  outcomeClosure: measuredClosure,
  closureCorrections: [
    {
      operationId: "op-correct",
      fingerprint: "f",
      actorId: "user_hana",
      at: "2026-11-03T10:00:00.000Z",
      field: "evidence",
      correction: "The report covers web checkout only.",
      reason: "Mobile was left out by mistake.",
      revision: 5,
    },
  ],
  reviewAnswers: [
    {
      name: "Rhea Reviewer",
      kind: "concern",
      at: "2026-10-20T15:00:00.000Z",
      reason: "The copy promises same-day refunds.",
    },
    { name: "Lee Looker", kind: "looks_good", at: "2026-10-20T16:00:00.000Z", reason: "" },
  ],
} as unknown as RequestDetail;

describe("the Activity stream (#721)", () => {
  it("replaces the Journey: one Activity section, with no outline, history fold or Conversation of its own", () => {
    const markup = render(closedWithResult);
    expect(markup).not.toContain('id="journey"');
    expect(markup).not.toContain('id="conversation"');
    expect(markup).not.toContain('id="request-activity"');
    expect(markup).not.toContain("Release and handover history");
    expect(markup).not.toContain("Requester:");
    expect(activity(markup)).toMatch(/<h2[^>]*id="activity-heading"[^>]*>Activity<\/h2>/);
    // No day groups ("1 update"), and no step headings of the old outline.
    expect(visible(activity(markup))).not.toMatch(/\d+ updates?\b/);
    expect(activity(markup)).not.toContain('aria-current="step"');
  });

  it("starts an Open Request's stream with who requested it, and draws no step that hasn't happened", () => {
    const rows = stream(render(open));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatch(new RegExp(`^Robin Requester requested this · ${DAY("20 Oct")}$`));
    expect(stream(render(open)).join(" ")).not.toMatch(/picked it up|marked it Done|closed it/);
  });

  it("carries a follow-up's reason on its first row, as prose", () => {
    const followUp = { ...open, followUpOf: "request-0", followUpReason: "Refunds still fail for saved cards." };
    const first = element(activity(render(followUp as RequestDetail)), "<li");
    expect(visible(first)).toMatch(/requested this · .*Refunds still fail for saved cards\.$/);
    expect(first).toMatch(/<p[^>]*>Refunds still fail for saved cards\.<\/p>/);
  });

  it("names the current assignee on the pickup row, and puts the comments among the rows by time", () => {
    // In saved order, as the Request's read gives them.
    const comments = [
      comment("c0", "2026-10-20T12:00:00.000Z", "Which browser?", "Robin Requester"),
      comment("c1", "2026-10-22T09:00:00.000Z", "Seen on iOS too."),
    ];
    const rows = stream(render(pickedUp, comments));
    expect(rows).toHaveLength(4);
    expect(rows[0]).toMatch(/^Robin Requester requested this/);
    expect(rows[1]).toMatch(/^Robin Requester .*Which browser\?$/);
    expect(rows[2]).toMatch(new RegExp(`^Dev Designer picked it up · ${DAY("21 Oct")}$`));
    expect(rows[3]).toMatch(/^Ana Analyst .*Seen on iOS too\.$/);
  });

  it("writes a release with its audience, evidence and value before it, and a handover with its reason, audience and evidence", () => {
    const rows = stream(render(measuring));
    expect(rows.map((row) => row.replace(/ · .*/, ""))).toEqual([
      "Robin Requester requested this",
      "Dev Designer picked it up",
      "Dev Designer marked it Done",
      // The release history's own words (historyLine). Who did it is a name the journey's read brings; the words, the
      // day and the facts are the saved Request's.
      "Release recorded by",
      "Handed over by",
    ]);
    expect(rows[3]).toContain("Released: 1 Oct. Audience: All shoppers. Due: 1 Nov.");
    expect(rows[3]).toContain("Evidence: See https://status.example.test/rollout");
    expect(rows[3]).toContain("Value before release: 58%.");
    expect(rows[3]).toContain("The due date does not close this Request automatically.");
    expect(rows[4]).toContain("Robin moved to the payments team.");
    // A handover keeps the release facts the history list gave it (spec #715: reason, audience and evidence).
    expect(rows[4]).toContain("Released: 1 Oct. Audience: All shoppers. Due: 1 Nov.");
    expect(rows[4]).toContain("Evidence: See https://status.example.test/rollout");
    // The evidence's web address opens in a new tab (B21).
    const rowsMarkup = element(activity(render(measuring)), 'aria-label="What happened and what was said"');
    expect(rowsMarkup).toMatch(/<a[^>]*href="https:\/\/status.example.test\/rollout"[^>]*target="_blank"/);
  });

  it("ends a Closed Request with its close, its evidence and window, each correction, and each reviewer's answer in its place", () => {
    const rows = stream(render(closedWithResult));
    expect(rows.map((row) => row.replace(/ · .*/, ""))).toEqual([
      "Robin Requester requested this",
      // After pickup the Reviewers section has gone, so each answer is a row at the time it was given.
      "Rhea Reviewer raised a concern",
      "Lee Looker said it looks good",
      "Dev Designer picked it up",
      "Dev Designer marked it Done",
      "Release recorded by",
      "Handed over by",
      "closed it with the result",
      "corrected the evidence",
    ]);
    expect(rows[1]).toContain("The copy promises same-day refunds.");
    expect(rows[7]).toContain("Evidence: Funnel report for October");
    expect(rows[7]).toContain("Observed 1 Oct to 31 Oct.");
    expect(rows[8]).toContain("The report covers web checkout only.");
    expect(rows[8]).toContain("Reason: Mobile was left out by mistake.");
    // Once Closed, the release no longer says its due date won't close it.
    expect(rows[5]).not.toContain("The due date does not close this Request automatically.");
    expect(render(closedWithResult)).not.toContain('id="reviewers"');
  });
});

describe("a voided release's row (spec #715)", () => {
  it("keeps its reason, and the voided release's audience and evidence, in the history's own words", () => {
    const voided = {
      ...releaseEvent,
      operationId: "op-void",
      at: "2026-10-27T09:00:00.000Z",
      input: { kind: "void", reason: "Recorded on the wrong Request.", neverExposed: true },
      previousRelease: releaseEvent.release,
      release: null,
      revision: 3,
    };
    const request = at("done", {
      pickedUpAt: "2026-10-21T09:00:00.000Z",
      doneAt,
      releaseState: { version: 1, ownerId: "user_robin", release: null, history: [releaseEvent, voided] },
    } as unknown as Partial<RequestDetail>);
    const row = stream(render(request)).at(-1)!;
    expect(row).toMatch(/^Incorrect release voided by · 27 Oct Recorded on the wrong Request\./);
    expect(row).toContain("Released: 1 Oct. Audience: All shoppers. Due: 1 Nov.");
    expect(row).toContain("Evidence: See https://status.example.test/rollout");
  });
});

describe("a closure correction's row (#279, decision 6)", () => {
  it("says the corrected result in the goal's own words: Passed or Didn’t pass for a check", () => {
    const check = {
      ...closedWithResult,
      outcomeClosure: { ...measuredClosure, primary: { kind: "pass_fail", passed: false } },
      closureCorrections: [
        {
          operationId: "c1",
          fingerprint: "f",
          actorId: "user_hana",
          at: "2026-11-03T10:00:00.000Z",
          field: "actual",
          correction: "Retested",
          reason: "Wrong build",
          value: { kind: "pass_fail", passed: true },
          revision: 5,
        },
      ],
    } as unknown as RequestDetail;
    const last = stream(render(check)).at(-1);
    expect(last).toMatch(/^corrected the actual result · 3 Nov Passed\. Retested Reason: Wrong build\.$/);
  });
});

describe("the Reviewers, in the brief while Open (#721)", () => {
  it("sit after the PRD while Open, and leave once the work is picked up", () => {
    const markup = render({ ...open, prdUrl: "https://docs.example.test/checkout-prd" } as RequestDetail);
    const order = ['id="problem"', 'id="prd"', 'id="reviewers"', 'aria-labelledby="activity-heading"'].map((mark) =>
      markup.indexOf(mark),
    );
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(render(pickedUp)).not.toContain('id="reviewers"');
  });
});

describe("your step's actions, after the stream (#721)", () => {
  const after = (markup: string) => {
    const section = activity(markup);
    return section.slice(section.indexOf('aria-label="What happened and what was said"'));
  };
  it("offers whoever may mark it Done a Mark Done after the stream, and a Viewer nothing (decision 4)", () => {
    // Not the assignee: the bar says whose step it is, and the step's actions still hold the move.
    const shown = after(render(pickedUp));
    expect(shown).toMatch(/<button[^>]*>[\s\S]*?Mark Done/);
    expect(after(render(pickedUp, [], { role: "viewer" }))).not.toMatch(/<button/);
  });
  it("never greys a lifecycle button, nor tells the reader what someone else must do", () => {
    for (const request of [open, pickedUp, measuring, closedWithResult]) {
      for (const role of ["member", "viewer"] as const) {
        const markup = activity(render(request, [], { role }));
        expect(markup).not.toMatch(/<button[^>]*\sdisabled=""/);
        expect(visible(markup)).not.toMatch(/Only the Requester|Mark Done when the work is finished|can’t be reopened/);
      }
    }
  });
  it("holds the comment box after the step, for a Viewer too", () => {
    for (const role of ["member", "viewer"] as const) {
      const markup = render(pickedUp, [], { role });
      const box = markup.indexOf('aria-label="Comment"');
      expect(box).toBeGreaterThan(markup.indexOf('aria-label="What happened and what was said"'));
      expect(markup.slice(box)).not.toContain("picked it up");
    }
  });
});
