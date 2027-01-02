import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { DropdownItem } from "@/components/arc/dropdown-menu/dropdown-menu";
import { ToastStackProvider } from "@/components/arc/toast-stack/toast-stack";
import { AppProviders } from "@/test/app-providers";
import type { RequestSidePanelData } from "@/lib/data/request-side-panel";
import type { RequestComment, RequestDetail } from "./detail-view";

// #635: what the Request page's bar, reading column and side panel offer each reader, in the server's first render.
// The islands render for real; only the router and the server actions they import are stand-ins.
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
// Radix draws a menu's items only once it opens in a browser, so the test reads what each More actions menu is given.
const menus = vi.hoisted(() => [] as { label: string; items: DropdownItem[] }[]);
vi.mock("@/components/arc/dropdown-menu/dropdown-menu", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/arc/dropdown-menu/dropdown-menu")>();
  return {
    ...actual,
    DropdownMenu: (props: Parameters<typeof actual.DropdownMenu>[0]) => {
      menus.push({ label: props.label, items: props.items });
      return createElement(actual.DropdownMenu, props);
    },
  };
});

import { RequestDetailPane } from "./request-detail-pane";
import { PeekStrip } from "./request-peek-content";
import {
  READER,
  at,
  bar,
  buttons,
  closed,
  needsBoth,
  needsGoal,
  needsPrd,
  noResult,
  open,
  panel,
  slot,
  text,
} from "./request-page-bar-fixtures";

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
          peekStrip: peek ? (slots) => createElement(PeekStrip, { ...slots, onOpenFullPage: vi.fn() }) : undefined,
        }),
      ),
    ),
  );

/** Five readers. The Requester is Robin and the assignee Dev. */
const READERS: Record<string, Reader> = {
  Admin: { role: "admin", userId: "user_admin" },
  Member: { role: "member", userId: READER },
  assignee: { role: "member", userId: "user_dev" },
  Requester: { role: "member", userId: "user_robin" },
  Viewer: { role: "viewer", userId: "user_vera" },
};
type Slot = ReturnType<typeof slot>;
const button = (name: string): Slot => ({ buttons: [name], lines: [] });
const line = (words: string): Slot => ({ buttons: [], lines: [words] });
const forAll = (state: Slot) => Object.fromEntries(Object.keys(READERS).map((who) => [who, state]));
/** Whoever can fix a blocked pickup (the Requester, an Admin) gets the button; everyone else reads the line. */
const fixers = (fix: string, others: string) => ({
  ...forAll(line(others)),
  Admin: button(fix),
  Requester: button(fix),
});

/** #718 (spec #715): the slot, per reader and stage. Measuring is read on 31 October and on 2 November. */
const STAGES: { stage: string; request: RequestDetail; now?: string; slots: Record<string, Slot> }[] = [
  {
    stage: "Open and ready",
    request: open,
    slots: { ...forAll(button("Pick up")), Viewer: line("Waiting for someone to pick it up") },
  },
  {
    stage: "Open, blocked on a PRD",
    request: needsPrd,
    slots: fixers("Add PRD or brief", "Needs a PRD or brief from Robin"),
  },
  {
    stage: "Open, blocked on the goal",
    request: needsGoal,
    slots: fixers("Finish the goal", "Needs a goal from Robin"),
  },
  {
    stage: "Open, blocked on the goal and a PRD",
    request: needsBoth,
    slots: fixers("Add PRD or brief", "Needs a PRD or brief from Robin"),
  },
  {
    stage: "In progress",
    request: at("in_progress"),
    slots: { ...forAll(line("Dev to mark it Done")), assignee: button("Mark Done") },
  },
  {
    stage: "Done",
    request: at("done"),
    slots: { ...forAll(line("Dev to record the release")), assignee: button("Record release") },
  },
  {
    stage: "Done with No measurable impact",
    request: noResult,
    slots: { ...forAll(line("Robin to close it")), Requester: button("Close without a result") },
  },
  {
    stage: "Measuring, before closing opens",
    request: at("measuring"),
    now: "2026-10-31T23:00:00Z",
    slots: { ...forAll(line("Robin to close it")), Requester: line("Close opens on 1 Nov") },
  },
  {
    stage: "Measuring, once closing opens",
    request: at("measuring"),
    now: "2026-11-02T09:00:00Z",
    slots: { ...forAll(line("Robin to close it")), Requester: button("Close Request") },
  },
  { stage: "Closed", request: closed, slots: forAll({ buttons: [], lines: [] }) },
];

describe("the bar's slot: only what you can do, and whose step it is (#718)", () => {
  for (const { stage, request, now, slots } of STAGES)
    for (const [who, reader] of Object.entries(READERS))
      it(`${stage}, for the ${who}: ${[...slots[who].buttons, ...slots[who].lines].join("") || "nothing"}`, () => {
        if (now) vi.useFakeTimers({ toFake: ["Date"], now: new Date(now) });
        try {
          for (const peek of [false, true]) {
            const markup = render(request, { ...reader, peek });
            expect(slot(markup)).toEqual(slots[who]);
            // Never greyed: no button in the bar is disabled for the reader's role or the Request's stage.
            expect(bar(markup)).not.toMatch(/<button[^>]*(?:\sdisabled=""|aria-disabled="true")/);
          }
        } finally {
          vi.useRealTimers();
        }
      });

  it("holds Back to Requests and the side panel toggle", () => {
    const shown = bar(render(open));
    expect(shown).toContain('aria-label="Back to Requests"');
    expect(shown).toMatch(
      /aria-label="Hide details"[^>]*aria-pressed="true"|aria-pressed="true"[^>]*aria-label="Hide details"/,
    );
  });

  it("waits for someone when nobody is assigned, or the assignee or the Requester has left", () => {
    expect(slot(render(at("in_progress", { assignedTo: null, assigneeName: null }))).lines).toEqual([
      "Waiting for someone to mark it Done",
    ]);
    expect(slot(render(at("done"), {}, { ...panel, assigneeLeft: true })).lines).toEqual([
      "Waiting for someone to record the release",
    ]);
    const former = { ...panel, requester: { name: "Former member", label: null, former: true } };
    expect(slot(render(at("measuring"), {}, former)).lines).toEqual(["Waiting for someone to close it"]);
    expect(slot(render(needsPrd, {}, former)).lines).toEqual(["Needs a PRD or brief"]);
  });

  it("shows the other person's avatar beside their first name, hidden from screen readers", () => {
    expect(bar(render(at("in_progress")))).toMatch(
      /<span(?=[^>]*role="img")(?=[^>]*aria-label="Dev Designer")(?=[^>]*aria-hidden="true")/,
    );
  });

  it("names Add PRD or brief in full, whatever its label shows on a phone", () => {
    expect(buttons(bar(render(needsPrd, READERS.Requester)))).toContain("Add PRD or brief");
  });

  it("gives a Viewer the comment box and no sentence about their role (#660, #661)", () => {
    const markup = render(open, { role: "viewer" });
    expect(text(markup)).not.toMatch(/You can comment|can’t change it/);
    expect(markup).toContain('aria-label="Comment"');
  });
});

/** Each More actions menu the bar draws, by its items' names; the first is the wide bar's, the second the narrow one's. */
const moreActions = (request: RequestDetail, reader: Reader) => {
  menus.length = 0;
  render(request, reader);
  return menus.filter((menu) => menu.label === "More actions");
};
const names = (items: DropdownItem[]) => items.map((item) => item.label);

describe("More actions (#718)", () => {
  it("lists Copy link, Copy code, Edit Request, then Delete Request last, apart and destructive", () => {
    for (const reader of [READERS.Admin, READERS.Requester]) {
      const [wide, narrow] = moreActions(open, reader);
      expect(names(wide.items)).toEqual(["Copy link", "Copy code", "Edit Request", "Delete Request"]);
      const [edit, remove] = wide.items.slice(-2);
      expect(edit.separatorBefore).toBe(true);
      expect(remove).toMatchObject({ separatorBefore: true, destructive: true });
      // #696: a phone's bar folds Subscribe into it.
      expect(names(narrow.items)).toEqual(["Copy link", "Copy code", "Subscribe", "Edit Request", "Delete Request"]);
    }
  });

  it("holds Edit Request and Delete only for an Open Request's creator or an Admin", () => {
    for (const reader of [READERS.Member, READERS.assignee, READERS.Viewer])
      expect(names(moreActions(open, reader)[0].items)).toEqual(["Copy link", "Copy code"]);
    for (const reader of [READERS.Admin, READERS.Requester])
      expect(names(moreActions(at("in_progress"), reader)[0].items)).toEqual(["Copy link", "Copy code"]);
  });

  it("puts Open full page in the preview's menu, as a link, before Edit Request", () => {
    const [wide, narrow] = moreActions(open, { ...READERS.Requester, peek: true });
    expect(names(wide.items)).toEqual(["Copy link", "Copy code", "Open full page", "Edit Request", "Delete Request"]);
    expect(names(narrow.items)).toEqual([
      "Copy link",
      "Copy code",
      "Open full page",
      "Subscribe",
      "Edit Request",
      "Delete Request",
    ]);
    const link = wide.items.find((item) => item.label === "Open full page")?.link;
    expect(renderToStaticMarkup(link!)).toMatch(/<a[^>]*href="\/requests\/request-1"/);
  });

  it("leaves Copy link, Copy code and Edit off the bar's face", () => {
    const shown = buttons(bar(render(open, READERS.Requester)));
    for (const name of ["Copy link", "Copy code LAN-7", "Copy code", "Edit Request", "Delete Request"])
      expect(shown).not.toContain(name);
  });
});

describe("the Request page's reading column (#635)", () => {
  it("puts the title, the meta line with its jump to the comments, then Problem and Goal, with no tabs (#719)", () => {
    const comments = [{ id: "c1", body: "Seen on iOS", createdAt: new Date(), authorName: "Ana" }];
    const markup = render(needsPrd, {}, panel, comments);
    expect(markup).not.toContain('role="tab"');
    expect(markup).toMatch(/<h1[^>]*tabindex="-1"[^>]*>Checkout fails on mobile</);
    const jump = markup.match(/<a[^>]*href="#conversation"[^>]*>([\s\S]*?)<\/a>/);
    expect(text(jump?.[1] ?? "").trim()).toBe("1 comment");
    // The spec's order: title, meta line, Problem, Goal, PRD, then today's Journey, Activity and Conversation (#721).
    const order = [
      "<h1",
      "data-detail-meta-line",
      'id="problem"',
      'id="expected-impact"',
      'id="prd"',
      'id="journey"',
      'id="conversation"',
    ].map((mark) => markup.indexOf(mark));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("titles the preview with an h2 and shows it in one column, without Back", () => {
    const markup = render(open, { peek: true });
    expect(markup).toMatch(/<h2[^>]*tabindex="-1"[^>]*>Checkout fails on mobile</);
    expect(markup).not.toContain('role="tab"');
    expect(markup).not.toContain('aria-label="Back to Requests"');
    expect(markup).toContain('id="conversation"');
  });
});

describe("the Request side panel (#635)", () => {
  it("holds the Requester's card, the properties, the follow-ups and their other Requests", () => {
    const shown = text(render(open));
    expect(shown).toMatch(/Robin Requester PM/);
    expect(shown).toContain("Status");
    expect(shown).toContain("Follow-ups");
    expect(shown).toMatch(/LAN-8 Retry the payment/);
    expect(shown).toMatch(/LAN-3 Saved cards vanish/);
  });

  it("says Former member for someone who left", () => {
    const former = { ...panel, requester: { name: "Former member", label: null, former: true } };
    expect(text(render(open, {}, former))).toContain("Former member");
  });

  it("names the Request a follow-up follows up", () => {
    const followUp = {
      ...panel,
      followUps: [],
      followUpOf: { id: "request-0", requestNumber: 2, title: "Payments fail", status: "closed" as const },
    };
    expect(text(render(open, {}, followUp))).toMatch(/Follow-up of LAN-2 Payments fail/);
  });
});
