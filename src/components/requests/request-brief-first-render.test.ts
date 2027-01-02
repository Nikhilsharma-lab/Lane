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
      followUpOf: {
        id: "request-0",
        requestNumber: 2,
        title: "Payments fail",
        status: "closed" as const,
        createdAt: "2026-10-02T09:00:00.000Z",
      },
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

  it("replaces the state line's Conversation (n) jump with one to the Activity stream (#721)", () => {
    const markup = render(open, {}, panel, [comment("c1")]);
    expect(text(markup)).not.toContain("Conversation (1)");
    expect(element(markup, 'data-detail-meta="comments"')).toMatch(/^<a[^>]*href="#activity"/);
  });
});

const plan = {
  kind: "measurement",
  version: 5,
  primary: {
    key: "definition",
    definitionId: "def-paid",
    name: "Invoices paid by due date",
    unit: "percent",
    current: 58,
    target: 70,
    noBaseline: false,
    check: "",
  },
  measurement: {
    audience: "all",
    platform: "web",
    windowDays: 30,
    exactDates: false,
    startDate: "",
    endDate: "",
  },
  guardrails: [
    {
      key: "definition",
      definitionId: "def-tickets",
      name: "Support tickets",
      unit: "count",
      current: null,
      operator: "at_most",
      limit: 50,
      noBaseline: false,
    },
  ],
};
const measured = { ...open, expectedImpact: plan } as unknown as RequestDetail;
const measuredClosure = {
  version: 1,
  kind: "measured",
  actorId: "user_robin",
  ownerId: "user_robin",
  closedAt: "2026-11-05T10:00:00Z",
  operationId: "op-2",
  fingerprint: "f",
  expected: plan,
  release: { exposureDate: "2026-10-01", audience: "All users", evidence: "Log", dueDate: "2026-11-01" },
  primary: { kind: "numeric", actual: 61, unit: "%" },
  guardrails: [{ metric: "Support tickets", operator: "at_most", limit: 50, unit: "count", actual: 64 }],
  evidence: "Stripe export",
  observedFrom: "2026-10-01",
  observedTo: "2026-10-31",
  learned: "Reminders help, but late payers need a second nudge.",
  revision: 2,
};
const closedMeasured = at("measuring", {
  expectedImpact: plan,
  agreementBlocked: true,
  outcomeClosure: measuredClosure,
} as unknown as Partial<RequestDetail>);
const goal = (markup: string) => element(markup, 'id="expected-impact"');

describe("the Goal in one shape (#719)", () => {
  it("says Goal once, then the metric and its goal on one line, a quiet line per guardrail and one for the rest", () => {
    const shown = goal(render(measured));
    expect(shown.match(/>Goal</g)).toHaveLength(1);
    expect(shown).not.toMatch(/<h[34]/);
    const lines = [...shown.matchAll(/<(p|li)[^>]*>([\s\S]*?)<\/\1>/g)].map(([, , content]) => text(content).trim());
    expect(lines).toEqual([
      "Invoices paid by due date · 70% (from 58%)",
      "Support tickets stays at or below 50",
      "All users · Web · 30 days after release",
    ]);
  });

  it("keeps a metric goal saved before measurement plans in the same shape", () => {
    const legacy = {
      ...open,
      expectedImpact: {
        kind: "metric",
        metric: "Signup completion",
        baseline: 40,
        target: 70,
        unit: "%",
        source: "Signup funnel",
        reviewAfterDays: 30,
      },
    } as unknown as RequestDetail;
    expect(text(goal(render(legacy)))).toMatch(
      /Goal Signup completion · 70% \(from 40%\) Data: Signup funnel · Check in 30 days/,
    );
  });

  it("says a missing current value is needed before pickup", () => {
    const needsCurrent = {
      ...open,
      expectedImpact: { ...plan, primary: { ...plan.primary, current: null } },
    } as unknown as RequestDetail;
    expect(text(goal(render(needsCurrent)))).toContain(
      "Invoices paid by due date · 70% Current value: required before pickup",
    );
  });

  it("puts the Result beside the goal once Closed, with each guardrail held or breached, then What we learned", () => {
    const shown = goal(render(closedMeasured));
    expect(text(shown)).toMatch(
      /Invoices paid by due date · 70% \(from 58%\) Result Reached 61%, 9 points short of the goal Support tickets stays at or below 50 · breached at 64 /,
    );
    expect(shown).toMatch(
      /<h3[^>]*>What we learned<\/h3>\s*<p[^>]*>Reminders help, but late payers need a second nudge.<\/p>/,
    );
  });

  it("shows a no-result closure's reason in the result's place", () => {
    const shown = text(goal(render(at("measuring", { ...closed, expectedImpact: plan } as Partial<RequestDetail>))));
    expect(shown).toMatch(
      /Invoices paid by due date · 70% \(from 58%\) Result Closed without a result: Other Shipped elsewhere/,
    );
  });
});

describe("No measurable impact (#719)", () => {
  it("shows a closure without a result in the result's place: its reason code, reason and What we learned", () => {
    const closedWithoutGoal = at("done", {
      noMeasurableImpactReason: "A copy change",
      exceptionClosure: {
        ...(closed.exceptionClosure as NonNullable<RequestDetail["exceptionClosure"]>),
        reasonCode: "cannot_measure",
        reason: "The copy shipped inside a larger release",
        release: null,
        learned: "Copy changes need their own flag to be measured.",
      },
    });
    const section = element(render(closedWithoutGoal), 'id="no-measurable-impact"');
    expect(text(section)).toMatch(
      /No measurable impact A copy change Result Closed without a result: Can’t be measured The copy shipped inside a larger release What we learned Copy changes need their own flag to be measured\./,
    );
    expect(section).toMatch(/<h3[^>]*>What we learned<\/h3>/);
  });

  it("says only its reason while the Request is still open to a result", () => {
    const section = element(
      render(at("done", { noMeasurableImpactReason: "A copy change" })),
      'id="no-measurable-impact"',
    );
    expect(text(section).trim()).toBe("No measurable impact A copy change");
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
