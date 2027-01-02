import { createElement, Fragment, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ToastStackProvider } from "@/components/arc/toast-stack/toast-stack";
import type { DropdownMenuProps } from "@/components/arc/dropdown-menu/dropdown-menu";
import { AppProviders } from "@/test/app-providers";
import { markupWords, withoutHidden } from "@/test/exposed-markup";
import type { ListCounts, OverviewRequest } from "@/lib/request-overview";

// Spec #715 (#717): the Requests list's status filter in the server's first render, on the whole list and on a Project
// page. The real list renders inside the (app) layout's providers; only the router is a stand-in, and Arc's menu,
// whose items Radix draws in a portal only once it opens, draws them in place by its documented item contract:
// a `checked` item is a menuitemradio, and `meta` is read with the label.
const state = vi.hoisted(() => ({ search: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(state.search),
  usePathname: () => "/",
}));
vi.mock("@/components/arc/dropdown-menu/dropdown-menu", () => ({
  DropdownMenu: ({ label, items, trigger }: DropdownMenuProps) =>
    createElement(
      Fragment,
      null,
      trigger ?? createElement("button", { type: "button" }, label),
      createElement(
        "div",
        { role: "menu", "aria-label": label },
        items.map((item) =>
          createElement(
            "div",
            {
              key: item.label,
              role: item.checked === undefined ? "menuitem" : "menuitemradio",
              "aria-checked": item.checked,
            },
            item.icon,
            item.label,
            item.meta,
          ),
        ),
      ),
    ),
}));

import { RequestsOverview } from "@/app/(app)/requests-overview";

const PROJECT = "0b6f6f43-37c4-4c39-9d5d-1f2b56f0e0a1";
const row = (id: string, status: OverviewRequest["status"], projectId: string | null): OverviewRequest => ({
  id,
  title: `Request ${id}`,
  reframedProblem: null,
  status,
  createdAt: "2026-10-01T09:00:00.000Z",
  creatorName: "Alex Morgan",
  assigneeName: null,
  projectId,
  projectName: projectId ? "Checkout" : null,
});
// Loaded: three Open, one In progress and two of the newest Done; the server counts the rest.
const rows = [
  row("o1", "open", PROJECT),
  row("o2", "open", PROJECT),
  row("o3", "open", null),
  row("p1", "in_progress", PROJECT),
  row("d1", "done", PROJECT),
  row("d2", "done", null),
];
const counts: ListCounts = {
  open: 3,
  in_progress: 1,
  done: 120,
  measuring: 7,
  closed: 30,
  due: 2,
  projects: {
    [PROJECT]: { open: 2, in_progress: 1, done: 40, measuring: 3, closed: 5, due: 1 },
    none: { open: 1, in_progress: 0, done: 80, measuring: 4, closed: 25, due: 1 },
  },
};

function render(search = "", statusCounts = counts) {
  state.search = search;
  const page: ReactElement = createElement(RequestsOverview, {
    requests: rows,
    statusCounts,
    hasOlderFinished: true,
    role: "member",
    canCreate: true,
    context: { orgId: "org_test" },
  });
  return renderToStaticMarkup(
    createElement(
      ToastStackProvider,
      null,
      createElement(AppProviders, { projects: [{ id: PROJECT, name: "Checkout", description: null }] }, page),
    ),
  );
}

/** The status filter's markup: its frame, up to the toolbar's next control. */
const statusFilter = (html: string) => {
  const start = html.indexOf('aria-label="Request status"');
  expect(start).toBeGreaterThan(-1);
  return html.slice(start, html.indexOf('aria-label="Filter by title"', start));
};
/** Words as assistive technology reads them. */
const heard = (html: string) => markupWords(withoutHidden(html));
const buttons = (html: string) => [...html.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/g)].map(([, inner]) => inner);
const items = (html: string) =>
  [...html.matchAll(/<div role="menuitemradio" aria-checked="(true|false)">([\s\S]*?)<\/div>/g)].map(
    ([, checked, inner]) => [heard(inner), checked === "true"],
  );

describe("the status filter is one menu (#717)", () => {
  it("is one button at every width, with the current view's full name and its count in words", () => {
    const filter = statusFilter(render("status=due"));
    expect(buttons(filter)).toHaveLength(1);
    expect(heard(buttons(filter)[0])).toBe("Due soon or overdue (2 Requests)");
    // The count shows as a bare number beside the name.
    expect(markupWords(buttons(filter)[0])).toMatch(/^Due soon or overdue 2\b/);
    // No measuring copy, no chips and no "N more" fold.
    expect(filter).not.toContain("measurement");
    expect(filter).not.toContain("data-chip");
    expect(filter).not.toMatch(/\d more/);
  });

  it("lists every status view with its count on the whole list, the current one checked as a radio", () => {
    expect(items(statusFilter(render("status=open")))).toEqual([
      ["All (161 Requests)", false],
      ["Open (3 Requests)", true],
      ["In progress (1 Request)", false],
      ["Done (120 Requests)", false],
      ["Measuring (7 Requests)", false],
      ["Closed (30 Requests)", false],
      ["Due soon or overdue (2 Requests)", false],
    ]);
  });

  it("counts within a Project page's Project, as its group headers do", () => {
    const html = render(`project=${PROJECT}`);
    expect(heard(buttons(statusFilter(html))[0])).toBe("All (51 Requests)");
    expect(items(statusFilter(html))).toEqual([
      ["All (51 Requests)", true],
      ["Open (2 Requests)", false],
      ["In progress (1 Request)", false],
      ["Done (40 Requests)", false],
      ["Measuring (3 Requests)", false],
      ["Closed (5 Requests)", false],
      ["Due soon or overdue (1 Request)", false],
    ]);
    const headers = [...html.matchAll(/data-grid-row="g:[^"]*"/g)].length;
    expect(headers).toBe(5);
    for (const name of [
      "Open, 2 Requests",
      "In progress, 1 Request",
      "Done, 40 Requests",
      "Measuring, 3 Requests",
      "Closed, 5 Requests",
    ])
      expect(html).toContain(`aria-label="${name}"`);
  });
});

describe("past the list's cap of Open and In progress rows (#717, decision 2)", () => {
  // The list loads at most 200 Open and In progress Requests; the server counts every one.
  const capped: ListCounts = {
    ...counts,
    open: 250,
    in_progress: 12,
    projects: {
      [PROJECT]: { ...counts.projects[PROJECT], open: 230, in_progress: 10 },
      none: { ...counts.projects.none, open: 20, in_progress: 2 },
    },
  };
  it("counts every Open and In progress Request on the whole list and within a Project", () => {
    expect(items(statusFilter(render("", capped))).slice(0, 3)).toEqual([
      ["All (419 Requests)", true],
      ["Open (250 Requests)", false],
      ["In progress (12 Requests)", false],
    ]);
    const html = render(`project=${PROJECT}`, capped);
    expect(items(statusFilter(html)).slice(0, 3)).toEqual([
      ["All (288 Requests)", true],
      ["Open (230 Requests)", false],
      ["In progress (10 Requests)", false],
    ]);
    // The group headers say the same.
    for (const name of ["Open, 230 Requests", "In progress, 10 Requests"])
      expect(html).toContain(`aria-label="${name}"`);
  });
});

describe("group headers (#717)", () => {
  it("show the name and a bare count beside it, and read the count in words", () => {
    const html = render(`project=${PROJECT}`);
    const header = html.match(/<div role="row"[^>]*aria-label="Done, 40 Requests"[^>]*>([\s\S]*?)<\/h2>/)!;
    expect(header).not.toBeNull();
    expect(markupWords(header[1])).toBe("Done 40");
  });
});
