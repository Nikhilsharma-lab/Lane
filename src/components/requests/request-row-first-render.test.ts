import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AppProviders } from "@/test/app-providers";
import { withoutHidden } from "@/test/exposed-markup";
import type { OverviewRequest } from "@/lib/request-overview";
import type { ReleaseState } from "@/lib/request-release";

// Spec #715 (#716): what a Request row shows in the server's first render, on both layouts: the Triage row beside the
// preview and the one-line row with the preview folded. The row renders for real inside the list's own providers, with
// the default Display the list starts with; only the router is a stand-in.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/",
}));

import { RequestRow } from "./request-row";
import { RequestRowPresentation } from "./row-presentation";
import { useRequestListView } from "./list-view-state";
import { columns } from "./tasks/columns";
import { DisplayProperties } from "./tasks/display-properties";

const LONG_TITLE =
  "Invoices sent from the billing settings page show last month's totals until the page is reloaded twice, and the PDF that goes out with them keeps showing the old tax rate";

const request: OverviewRequest = {
  id: "request-1",
  requestNumber: 12,
  title: "Signup drops at the phone step",
  reframedProblem: null,
  status: "in_progress",
  createdAt: "2026-10-01T09:00:00.000Z",
  creatorName: "Alex Morgan",
  requesterName: "Robin Requester",
  assigneeName: "Sam Lee",
  assignedTo: "sam",
  projectId: "project-1",
  projectName: "Website",
  labelKeys: ["bug", "improvement"],
  priority: "high",
  canEdit: true,
};

type Options = {
  layout?: "triage" | "line";
  visibility?: Record<string, boolean>;
  original?: OverviewRequest | null;
  followUps?: number;
};

/** The row as the list draws it, with the list's default Display unless `visibility` changes a part of it. */
function render(row: OverviewRequest, { layout = "triage", visibility = {}, original, followUps }: Options = {}) {
  function Row() {
    const [view] = useRequestListView();
    return createElement(RequestRow, {
      request: row,
      columns,
      visibility: { ...view.columnVisibility, ...visibility },
      checked: false,
      disabled: false,
      layout,
      original,
      followUps,
      onCheckedChange: () => {},
    });
  }
  const identities = Object.fromEntries(
    [row, ...(original ? [original] : [])].map((item) => [
      item.id,
      { code: `LAN-${item.requestNumber}`, priority: item.priority ?? "none" },
    ]),
  );
  return renderToStaticMarkup(
    createElement(
      AppProviders,
      null,
      createElement(RequestRowPresentation, { value: { identities, menuItems: () => [] } }, createElement(Row)),
    ),
  );
}
const text = (markup: string) =>
  markup
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

describe("a Triage row (#716)", () => {
  it("leads with its title, then the status and priority glyphs and the code on the line under it", () => {
    const row = render(request);
    const [title, status, priority, code] = [
      row.indexOf("data-request-title"),
      row.indexOf('aria-label="Status: In progress"'),
      row.indexOf('aria-label="Priority: High"'),
      row.indexOf("data-request-code"),
    ];
    expect(title).toBeGreaterThan(-1);
    expect(status).toBeGreaterThan(title);
    expect(priority).toBeGreaterThan(status);
    expect(code).toBeGreaterThan(priority);
  });

  it("draws a long title whole, with no tooltip, and reads it whole in the row's name", () => {
    const row = render({ ...request, title: LONG_TITLE });
    expect(LONG_TITLE).toHaveLength(170);
    const link = row.match(/<a [^>]*data-request-title[^>]*>([\s\S]*?)<\/a>/)!;
    expect(link[1]).toBe(LONG_TITLE.replace(/'/g, "&#x27;"));
    expect(link[0]).not.toMatch(/\stitle="/);
    expect(row).toContain(`aria-label="LAN-12, ${LONG_TITLE.replace(/'/g, "&#x27;")}. In progress`);
  });

  it("shows the age at the end of the title's line", () => {
    const row = render(request);
    const titleLink = row.indexOf("data-request-title");
    const age = row.indexOf("<time");
    expect(age).toBeGreaterThan(titleLink);
    expect(age).toBeLessThan(row.indexOf('aria-label="Status: In progress"'));
  });
});

describe("a row's signals, on both layouts (#716)", () => {
  const open = {
    ...request,
    status: "open" as const,
    assignedTo: null,
    assigneeName: null,
    needsPrd: true,
    reviewState: { concerns: [{ name: "Priya", reason: "No API yet." }], unanswered: 0 },
  };
  const measuring: OverviewRequest = {
    ...request,
    status: "done",
    releaseState: {
      version: 1,
      ownerId: "alex",
      history: [],
      release: {
        exposureDate: "2026-10-01",
        audience: "All shoppers",
        evidence: "Rollout log",
        // Due within the next few days, whatever day the test runs.
        dueDate: new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10),
        startDate: "2026-10-01",
        windowKind: "relative",
      },
    } satisfies ReleaseState,
  };
  for (const layout of ["triage", "line"] as const)
    it(`reads blocked, concerns and due as words on the ${layout} row`, () => {
      const shown = text(render(open, { layout }));
      expect(shown).toContain("Needs a PRD or brief");
      expect(shown).toContain("1 concern");
      expect(text(render(measuring, { layout }))).toMatch(/Due (in \d days?|today)/);
    });

  for (const layout of ["triage", "line"] as const)
    it(`offers Follow-up of and the follow-ups fold as text buttons on the ${layout} row`, () => {
      const original = { ...request, id: "request-0", requestNumber: 8 };
      const row = render(request, { layout, original, followUps: 2 });
      const buttons = [
        ...row.matchAll(/<button[^>]*data-row-property="(follow-up-of|follow-ups)"[^>]*>([\s\S]*?)<\/button>/g),
      ];
      expect(buttons.map((button) => [button[1], text(button[2])])).toEqual([
        ["follow-up-of", "Follow-up of LAN-8"],
        ["follow-ups", "2 follow-ups"],
      ]);
      expect(row).toContain('aria-label="Hide 2 follow-ups"');
    });
});

describe("a row's labels, Project and assignee, on both layouts (#716)", () => {
  for (const layout of ["triage", "line"] as const) {
    it(`draws the labels as dots, named as text, on the ${layout} row`, () => {
      const row = render(request, { layout });
      const labels = row.match(/<button[^>]*data-property="requestType"[^>]*>([\s\S]*?)<\/button>/)!;
      expect(labels[0]).toContain('aria-label="Labels: Bug, Improvement"');
      // Dots only: the names are in the trigger's name and its tooltip, not drawn on the row.
      expect(text(labels[1])).toBe("");
      expect(row).toMatch(/aria-label="LAN-12, [^"]*, Bug, Improvement,/);
    });

    it(`shows the Project as its name, keeping its popover, on the ${layout} row`, () => {
      const project = render(request, { layout }).match(
        /<button[^>]*data-property="project"[^>]*>([\s\S]*?)<\/button>/,
      )!;
      expect(project[0]).toContain('aria-haspopup="dialog"');
      expect(text(project[1])).toBe("Website");
    });

    it(`shows one avatar, the assignee's, and a dashed circle for nobody on the ${layout} row`, () => {
      const assigned = render(request, { layout, visibility: { requester: true } });
      expect([...assigned.matchAll(/role="img"/g)]).toHaveLength(1);
      expect(assigned).toContain('aria-label="Sam Lee"');
      const nobody = render({ ...request, assignedTo: null, assigneeName: null }, { layout });
      expect(nobody).not.toContain('role="img"');
      expect(nobody).toMatch(/<button[^>]*aria-label="Assignee: Unassigned"[^>]*><span[^>]*data-nobody=""/);
    });
  }
});

describe("Display on Request rows (#716)", () => {
  for (const layout of ["triage", "line"] as const) {
    it(`leaves the Requester off by default and shows it when switched on, on the ${layout} row`, () => {
      expect(text(withoutHidden(render(request, { layout })))).not.toContain("Robin Requester");
      const shown = render(request, { layout, visibility: { requester: true } });
      expect(shown).toMatch(/<button[^>]*aria-label="Requester: Robin Requester"[^>]*>[\s\S]*?Robin Requester/);
      // Whoever filed it, where the list read names no Requester.
      expect(render({ ...request, requesterName: undefined }, { layout, visibility: { requester: true } })).toContain(
        'aria-label="Requester: Alex Morgan"',
      );
    });
  }

  it("offers one Requester switch, off by default, and no Submitted by", () => {
    function Display() {
      const [view] = useRequestListView();
      return createElement(DisplayProperties, {
        columns,
        columnVisibility: view.columnVisibility,
        onVisibilityChange: () => {},
      });
    }
    const panel = renderToStaticMarkup(createElement(AppProviders, null, createElement(Display)));
    const switches = [...panel.matchAll(/<button[^>]*aria-pressed="(true|false)"[^>]*>([\s\S]*?)<\/button>/g)].map(
      (chip) => [text(chip[2]), chip[1]],
    );
    expect(switches).toEqual([
      ["Status", "true"],
      ["Project", "true"],
      ["Assignee", "true"],
      ["Submitted", "true"],
      ["Labels", "true"],
      ["Requester", "false"],
    ]);
  });

  it("shows or hides each part of a Triage row with its switch", () => {
    const parts = {
      status: 'aria-label="Status: In progress"',
      project: 'data-property="project"',
      requestType: 'data-property="requestType"',
      requester: 'data-property="requester"',
      createdAt: "<time",
      pickedUpBy: 'data-property="pickedUpBy"',
    };
    const all = Object.fromEntries(Object.keys(parts).map((key) => [key, true]));
    for (const [key, marker] of Object.entries(parts)) {
      expect(render(request, { visibility: all }), `${key} on`).toContain(marker);
      expect(render(request, { visibility: { ...all, [key]: false } }), `${key} off`).not.toContain(marker);
    }
  });
});
