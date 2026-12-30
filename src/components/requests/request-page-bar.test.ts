import { createElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastStackProvider } from "@/components/arc/toast-stack/toast-stack";
import { AppProviders } from "@/test/app-providers";
import type { RequestSidePanelData } from "@/lib/data/request-side-panel";
import type { DropdownItem } from "@/components/arc/dropdown-menu/dropdown-menu";
import type { PeekBarSlots, RequestComment, RequestDetail } from "./detail-view";

// #635, #718 (spec #715): what the bar, beside the preview and on the Request page, offers each reader at each stage,
// in the server's first render. The islands render for real; only the router, the server actions they import and the
// menu's popup are stand-ins. A menu only draws its items once opened, so the stand-in draws them in place, in order.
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
vi.mock("@/components/arc/dropdown-menu/dropdown-menu", () => ({
  DropdownMenu: ({ label, items, trigger }: { label: string; items: DropdownItem[]; trigger?: ReactElement }) =>
    createElement(
      "div",
      null,
      trigger,
      createElement(
        "ul",
        { role: "menu", "aria-label": label },
        items.map((item) =>
          createElement(
            "li",
            {
              key: item.label,
              role: "menuitem",
              "data-separator-before": item.separatorBefore ? "" : undefined,
              "data-destructive": item.destructive ? "" : undefined,
            },
            item.label,
          ),
        ),
      ),
    ),
}));

import { RequestDetailPane } from "./request-detail-pane";
import { PeekStrip } from "./request-peek-content";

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
  createdAt: new Date("2026-10-20T10:00:00Z"),
  creatorName: "Robin Requester",
  assigneeName: null,
  agreementRevision: 1,
  reviewerOutline: [],
} as unknown as RequestDetail;
const goal = {
  kind: "metric",
  metric: "Checkout completion",
  unit: "%",
  baseline: 40,
  target: 60,
  guardrail: null,
} as unknown as RequestDetail["expectedImpact"];
const release = {
  exposureDate: "2026-10-01",
  audience: "All shoppers",
  evidence: "Rollout log",
  dueDate: "2026-11-01",
  startDate: "2026-10-01",
  windowKind: "relative",
};
const worked = (status: "in_progress" | "done" | "measuring", facts: Partial<RequestDetail> = {}): RequestDetail =>
  ({
    ...open,
    status: status === "measuring" ? "done" : status,
    assignedTo: "user_dev",
    assigneeName: "Dev Designer",
    ...(status === "measuring" ? { releaseState: { version: 1, ownerId: "user_robin", release, history: [] } } : {}),
    ...facts,
  }) as RequestDetail;

const panel: RequestSidePanelData = {
  requester: { name: "Robin Requester", label: "PM", former: false },
  followUpOf: null,
  followUps: [],
  others: [],
  assigneeLeft: false,
};

type Role = "admin" | "member" | "assignee" | "requester" | "viewer";
const READERS: Record<Role, { userId: string; admin?: boolean; viewer?: boolean }> = {
  admin: { userId: "user_admin", admin: true },
  member: { userId: "user_member" },
  assignee: { userId: "user_dev" },
  requester: { userId: "user_robin" },
  viewer: { userId: "user_viewer", viewer: true },
};

const render = (
  request: RequestDetail,
  role: Role = "member",
  { sidePanel = panel, preview = false, comments = [] as RequestComment[] } = {},
) => {
  const reader = READERS[role];
  return renderToStaticMarkup(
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
          currentUserId: reader.userId,
          viewerName: "Reader",
          isAdmin: Boolean(reader.admin),
          readOnly: Boolean(reader.viewer),
          sidePanel,
          peekStrip: preview
            ? (slots: PeekBarSlots): ReactNode => createElement(PeekStrip, { ...slots, onOpenFullPage: vi.fn() })
            : undefined,
        }),
      ),
    ),
  );
};
const text = (markup: string) =>
  markup
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
/** The bar: the page strip, up to the end of its header. */
const bar = (markup: string) => {
  const start = markup.indexOf('data-slot="page-strip"');
  return markup.slice(start, markup.indexOf("</header>", start));
};
/** What the bar's one slot holds: its words (a button's by its name) and its buttons. */
const slot = (markup: string) => {
  const shown = bar(markup);
  const start = shown.indexOf("data-bar-slot");
  if (start < 0) return { words: "", buttons: [] as string[] };
  // The slot ends where the panel toggle, the bar's last control, starts.
  const end = shown.slice(start).search(/<button[^>]*aria-label="(?:Hide|Show) details"/);
  const held = `<${shown.slice(start, end < 0 ? undefined : start + end)}`;
  const buttons = [...held.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].map(
    ([, attributes, inside]) => /aria-label="([^"]*)"/.exec(attributes)?.[1] ?? text(inside),
  );
  // What it says aloud: an avatar's initials are drawn for the eye only.
  const read = held
    .replace(/<button[\s\S]*?<\/button>/g, " ")
    .replace(/<span[^>]*aria-hidden="true"[^>]*>[^<]*<\/span>/g, "");
  return { words: text(read), buttons };
};
const LIFECYCLE =
  /<button[^>]*\sdisabled=""[^>]*>[^<]*(?:Pick up|Mark Done|Record release|Close Request|Close without a result)/;
/** More actions' items, in order, each with whether a separator comes before it and whether it is destructive. */
const moreActions = (markup: string) => {
  const menu = bar(markup).match(/<ul role="menu" aria-label="More actions">([\s\S]*?)<\/ul>/)?.[1] ?? "";
  return [...menu.matchAll(/<li([^>]*)>([^<]*)<\/li>/g)].map(
    ([, attributes, label]) =>
      `${attributes.includes("data-separator-before") ? "— " : ""}${label}${attributes.includes("data-destructive") ? " (destructive)" : ""}`,
  );
};

afterEach(() => {
  vi.useRealTimers();
});

type Expected = { buttons?: string[]; words?: string };
const nothing: Expected = { buttons: [], words: "" };
const button = (name: string): Expected => ({ buttons: [name], words: "" });
const line = (words: string): Expected => ({ buttons: [], words });

// The spec's Slot states (#715, "The action bar"), for each role at each stage. Robin filed the Request; Dev has it.
const STAGES: { stage: string; request: RequestDetail; now?: string; slots: Record<Role, Expected> }[] = [
  {
    stage: "Open, ready",
    request: open,
    slots: {
      admin: button("Pick up"),
      member: button("Pick up"),
      assignee: button("Pick up"),
      requester: button("Pick up"),
      viewer: line("Waiting for someone to pick it up"),
    },
  },
  {
    stage: "Open, blocked on a PRD",
    request: {
      ...open,
      expectedImpact: goal,
      pickupBlockedReason: { code: "prd", reason: "Add a PRD or brief before pickup." },
    },
    slots: {
      admin: button("Add PRD or brief"),
      member: line("Needs a PRD or brief from Robin"),
      assignee: line("Needs a PRD or brief from Robin"),
      requester: button("Add PRD or brief"),
      viewer: line("Needs a PRD or brief from Robin"),
    },
  },
  {
    stage: "In progress",
    request: worked("in_progress"),
    slots: {
      admin: line("Dev to mark it Done"),
      member: line("Dev to mark it Done"),
      assignee: button("Mark Done"),
      requester: line("Dev to mark it Done"),
      viewer: line("Dev to mark it Done"),
    },
  },
  {
    stage: "Done",
    request: worked("done"),
    slots: {
      admin: line("Dev to record the release"),
      member: line("Dev to record the release"),
      assignee: button("Record release"),
      requester: line("Dev to record the release"),
      viewer: line("Dev to record the release"),
    },
  },
  {
    stage: "Done with No measurable impact",
    request: worked("done", { noMeasurableImpactReason: "A copy fix nobody measures." }),
    slots: {
      admin: line("Robin to close it"),
      member: line("Robin to close it"),
      assignee: line("Robin to close it"),
      requester: button("Close without a result"),
      viewer: line("Robin to close it"),
    },
  },
  {
    stage: "Measuring, before closing opens",
    request: worked("measuring"),
    now: "2026-10-31T23:00:00Z",
    slots: {
      admin: line("Robin to close it"),
      member: line("Robin to close it"),
      assignee: line("Robin to close it"),
      requester: line("Close opens on 1 Nov"),
      viewer: line("Robin to close it"),
    },
  },
  {
    stage: "Measuring, once closing opens",
    request: worked("measuring"),
    now: "2026-11-01T09:00:00Z",
    slots: {
      admin: line("Robin to close it"),
      member: line("Robin to close it"),
      assignee: line("Robin to close it"),
      requester: button("Close Request"),
      viewer: line("Robin to close it"),
    },
  },
  {
    stage: "Closed",
    request: worked("measuring", {
      agreementBlocked: true,
      outcomeClosure: { kind: "measured", release } as unknown as RequestDetail["outcomeClosure"],
    }),
    slots: { admin: nothing, member: nothing, assignee: nothing, requester: nothing, viewer: nothing },
  },
];

describe("the bar's slot (#718): only what you can do, and whose step it is", () => {
  for (const { stage, request, now, slots } of STAGES)
    for (const [role, expected] of Object.entries(slots) as [Role, Expected][])
      for (const preview of [false, true])
        it(`${stage}, read by ${role === "assignee" || role === "requester" ? "the" : "a"} ${role}${preview ? ", in the preview" : ""}`, () => {
          if (now) vi.useFakeTimers({ toFake: ["Date"], now: new Date(now) });
          const markup = render(request, role, { preview });
          expect(slot(markup)).toEqual(expected);
          expect(bar(markup)).not.toMatch(LIFECYCLE);
        });

  it("names nobody when nobody has the step or the person has left", () => {
    expect(slot(render(worked("in_progress", { assignedTo: null, assigneeName: null })))).toEqual(
      line("Waiting for someone to mark it Done"),
    );
    expect(slot(render(worked("done"), "member", { sidePanel: { ...panel, assigneeLeft: true } }))).toEqual(
      line("Waiting for someone to record the release"),
    );
    const former = { ...panel, requester: { name: "Former member", label: null, former: true } };
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-01T09:00:00Z") });
    expect(slot(render(worked("measuring"), "member", { sidePanel: former }))).toEqual(
      line("Waiting for someone to close it"),
    );
  });

  it("shows the other person's avatar with their first name and step", () => {
    const held = bar(render(worked("in_progress")));
    const start = held.indexOf("data-bar-slot");
    expect(held.slice(start)).toMatch(/role="img"[^>]*aria-hidden="true"[^>]*>|aria-hidden="true"[^>]*role="img"/);
    expect(held.slice(start)).toMatch(/>DD</);
  });

  // Nikhil, 2026-12-25 (spec #715, decision 3): an unfinished goal mirrors the PRD; the PRD comes first.
  it("offers Finish the goal to whoever can finish it, and tells everyone else whose it is", () => {
    const plan = {
      ...open,
      expectedImpact: { ...goal, baseline: null },
      prdUrl: "https://docs.example.test/prd",
      pickupBlockedReason: { code: "plan", reason: "Add the metric’s current value before pickup." },
    } as RequestDetail;
    expect(slot(render(plan, "requester"))).toEqual(button("Finish the goal"));
    expect(slot(render(plan, "admin"))).toEqual(button("Finish the goal"));
    expect(slot(render(plan, "member"))).toEqual(line("Needs a goal from Robin"));
    expect(slot(render(plan, "viewer"))).toEqual(line("Needs a goal from Robin"));
    const both = { ...plan, prdUrl: null };
    expect(slot(render(both, "requester"))).toEqual(button("Add PRD or brief"));
    expect(slot(render(both, "member"))).toEqual(line("Needs a PRD or brief from Robin"));
  });

  it("never says what a Viewer can't do (#660, #661), and keeps a Viewer's comment box", () => {
    for (const { request } of STAGES) {
      const markup = render(request, "viewer");
      expect(markup).not.toContain("You can comment but not change this Request.");
      expect(markup).toMatch(/<textarea[^>]*aria-label="Comment"/);
    }
  });

  it("puts Close in no plain-text link once a Request is Closed", () => {
    const closed = STAGES.at(-1)!.request;
    expect(bar(render(closed, "admin"))).not.toMatch(/<a[^>]*href="#journey"/);
  });
});

describe("the bar's face and More actions (#718, #696)", () => {
  it("holds Back, the code, Subscribe, More actions, the slot and the panel toggle, in that order", () => {
    const shown = bar(render(open, "requester"));
    const order = [
      'aria-label="Back to Requests"',
      ">LAN-7<",
      'aria-label="Subscribe"',
      'aria-label="More actions"',
      "data-bar-slot",
      'aria-label="Hide details"',
    ].map((mark) => shown.indexOf(mark));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    // Copy link and Copy code are in More actions only, at every width; so are Edit Request and Delete Request.
    expect(shown).not.toMatch(/<button[^>]*aria-label="Copy (link|code)/);
  });

  it("lists Copy link, Copy code, then Edit Request and Delete Request apart, for the Requester or an Admin while Open", () => {
    const editable = ["Copy link", "Copy code", "— Edit Request", "— Delete Request (destructive)"];
    expect(moreActions(render(open, "requester"))).toEqual(editable);
    expect(moreActions(render(open, "admin"))).toEqual(editable);
    for (const role of ["member", "assignee", "viewer"] as const)
      expect(moreActions(render(open, role))).toEqual(["Copy link", "Copy code"]);
    expect(moreActions(render(worked("in_progress"), "requester"))).toEqual(["Copy link", "Copy code"]);
    expect(moreActions(render(worked("in_progress"), "admin"))).toEqual(["Copy link", "Copy code"]);
  });

  it("adds Open full page in the preview, before Edit Request", () => {
    expect(moreActions(render(open, "requester", { preview: true }))).toEqual([
      "Copy link",
      "Copy code",
      "Open full page",
      "— Edit Request",
      "— Delete Request (destructive)",
    ]);
    expect(moreActions(render(open, "viewer", { preview: true }))).toEqual([
      "Copy link",
      "Copy code",
      "Open full page",
    ]);
  });
});

describe("the Request page's reading column (#635)", () => {
  it("puts the title, the state line with its Conversation jump, then Problem and Goal, with no tabs", () => {
    const comments = [{ id: "c1", body: "Seen on iOS", createdAt: new Date(), authorName: "Ana" }];
    const markup = render(open, "member", { comments });
    expect(markup).not.toContain('role="tab"');
    expect(markup).toMatch(/<h1[^>]*tabindex="-1"[^>]*>Checkout fails on mobile</);
    const jump = markup.match(/<a[^>]*href="#conversation"[^>]*>([\s\S]*?)<\/a>/);
    expect(text(jump?.[1] ?? "")).toBe("Conversation (1)");
    const order = ["<h1", 'id="problem"', 'id="journey"', 'id="conversation"'].map((mark) => markup.indexOf(mark));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("titles the preview with an h2 and shows it in one column, without Back", () => {
    const markup = render(open, "member", { preview: true });
    expect(markup).toMatch(/<h2[^>]*tabindex="-1"[^>]*>Checkout fails on mobile</);
    expect(markup).not.toContain('role="tab"');
    expect(markup).not.toContain('aria-label="Back to Requests"');
    expect(markup).toContain('id="conversation"');
  });

  // #718: below a 1080 window and in a narrow preview a line reads in full under the title; the stylesheet picks one.
  it("puts the slot's line under the title too, and never its button", () => {
    const header = (markup: string) =>
      text(markup.match(/<header[^>]*data-detail-title=""[\s\S]*?<\/header>/)?.[0] ?? "");
    expect(header(render(worked("in_progress")))).toContain("Dev to mark it Done");
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-31T23:00:00Z") });
    expect(header(render(worked("measuring"), "requester"))).toContain("Close opens on 1 Nov");
    const blocked = { ...open, expectedImpact: goal, pickupBlockedReason: { code: "prd" as const, reason: "x" } };
    expect(header(render(blocked, "member"))).toContain("Needs a PRD or brief from Robin");
    expect(header(render(blocked, "requester"))).not.toContain("PRD or brief from");
    expect(header(render(open, "viewer"))).toContain("Waiting for someone to pick it up");
  });
});

describe("the Request side panel (#635)", () => {
  const withRequests = {
    ...panel,
    followUps: [{ id: "request-2", requestNumber: 8, title: "Retry the payment", status: "open" as const }],
    others: [{ id: "request-3", requestNumber: 3, title: "Saved cards vanish", status: "in_progress" as const }],
  };
  it("holds the Requester's card, the properties, the follow-ups and their other Requests", () => {
    const shown = text(render(open, "member", { sidePanel: withRequests }));
    expect(shown).toMatch(/Robin Requester PM/);
    expect(shown).toContain("Status");
    expect(shown).toContain("Follow-ups");
    expect(shown).toMatch(/LAN-8 Retry the payment/);
    expect(shown).toMatch(/LAN-3 Saved cards vanish/);
  });

  it("says Former member for someone who left", () => {
    const former = { ...panel, requester: { name: "Former member", label: null, former: true } };
    expect(text(render(open, "member", { sidePanel: former }))).toContain("Former member");
  });

  it("names the Request a follow-up follows up", () => {
    const followUp = {
      ...panel,
      followUpOf: { id: "request-0", requestNumber: 2, title: "Payments fail", status: "closed" as const },
    };
    expect(text(render(open, "member", { sidePanel: followUp }))).toMatch(/Follow-up of LAN-2 Payments fail/);
  });
});
