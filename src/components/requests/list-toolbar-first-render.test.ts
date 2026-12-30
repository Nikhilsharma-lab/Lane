import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AppProviders } from "@/test/app-providers";
import { buttonsIn } from "@/test/exposed-markup";
import type { OverviewRequest } from "@/lib/request-overview";

// Spec #715 (#717): what the Requests list's toolbar shows in the server's first render. The toolbar renders for real
// inside the list's own providers; only the router is a stand-in, and the status menu is drawn open (Radix keeps a
// closed menu's items out of the page, and a first render can't press its button).
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/",
}));
vi.mock("@radix-ui/react-dropdown-menu", async (importOriginal) => {
  const radix = await importOriginal<typeof import("@radix-ui/react-dropdown-menu")>();
  const { createElement: h } = await import("react");
  return {
    ...radix,
    Root: (props: ComponentProps<typeof radix.Root>) => h(radix.Root, { ...props, defaultOpen: true, modal: false }),
    Portal: ({ children }: { children?: React.ReactNode }) => children,
  };
});

import { DataTableToolbar } from "./tasks/data-table-toolbar";
import { columns } from "./tasks/columns";

const request = (id: string, status: OverviewRequest["status"], projectId: string | null = null): OverviewRequest => ({
  id,
  title: `Request ${id}`,
  reframedProblem: null,
  status,
  createdAt: "2026-10-01T09:00:00.000Z",
  creatorName: "Alex Morgan",
  assigneeName: null,
  projectId,
  projectName: projectId ? "Website" : null,
});

/** Two Open and one In progress Request in Website, one Open without a Project, and the latest Done ones loaded. */
const rows = [
  request("a", "open", "website"),
  request("b", "open", "website"),
  request("c", "in_progress", "website"),
  request("d", "open"),
  request("e", "done", "website"),
];
/** Every finished Request on the server, most of them older than the loaded ones. */
const finishedCounts = {
  done: 9,
  measuring: 4,
  closed: 7,
  due: 1,
  byProject: {
    website: { done: 6, measuring: 3, closed: 2, due: 1 },
    none: { done: 3, measuring: 1, closed: 5, due: 0 },
  },
};

type Props = ComponentProps<typeof DataTableToolbar>;
function render(props: Partial<Props> = {}) {
  return renderToStaticMarkup(
    createElement(
      AppProviders,
      null,
      createElement(DataTableToolbar, {
        data: rows,
        finishedCounts,
        filter: "all",
        title: "",
        project: "all",
        requestType: "",
        matchCount: rows.length,
        columns,
        columnVisibility: {},
        ordering: "newest",
        grouping: "status",
        onOrderingChange: () => {},
        onGroupingChange: () => {},
        onFilterChange: () => {},
        onStatusChange: () => {},
        onVisibilityChange: () => {},
        onClear: () => {},
        summaryOpen: false,
        previewFolded: false,
        onPreviewFoldChange: () => {},
        ...props,
      }),
    ),
  );
}
const text = (markup: string) =>
  markup
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
/** The status menu's button and its items, each item's words and whether it is the current one. */
function statusMenu(markup: string) {
  const triggers: string[] = markup.match(/<button[^>]*aria-haspopup="menu"[^>]*>[\s\S]*?<\/button>/g) ?? [];
  const items = [...markup.matchAll(/<div[^>]*role="(menuitem\w*)"[^>]*>([\s\S]*?)<\/div>/g)].map((match) => ({
    role: match[1],
    checked: /aria-checked="true"/.test(match[0]),
    words: text(match[2]),
  }));
  return { triggers, items };
}

describe("the status menu (#717)", () => {
  it("is one button with the view's glyph, its whole name, its count and a chevron", () => {
    const markup = render({ filter: "due" });
    const { triggers } = statusMenu(markup);
    expect(triggers).toHaveLength(1);
    const [trigger] = triggers;
    expect(trigger).toMatch(/<svg[^>]*lucide-calendar-clock/);
    // The count shows bare and is heard in words.
    expect(buttonsIn(trigger)[0].name).toBe("Due soon or overdue 1 Request");
    expect(trigger).toMatch(/aria-hidden="true"[^>]*>1<\/span>/);
    expect(trigger).toMatch(/lucide-chevron-down/);
    // No pill row, no measuring copy and no "N more" fold.
    expect(markup).not.toContain("data-chip");
    expect(markup).not.toContain("more</");
  });

  it("lists every view with its glyph and count as radios, the current one checked", () => {
    const { items } = statusMenu(render({ filter: "open" }));
    expect(items.map((item) => [item.words, item.checked])).toEqual([
      ["All 24", false],
      ["Open 3", true],
      ["In progress 1", false],
      ["Done 9", false],
      ["Measuring 4", false],
      ["Closed 7", false],
      ["Due soon or overdue 1", false],
    ]);
    expect(items.every((item) => item.role === "menuitemradio")).toBe(true);
  });

  it("counts within the Project the page shows, the server's finished counts included", () => {
    const { items, triggers } = statusMenu(render({ project: "website", filter: "closed" }));
    expect(items.map((item) => item.words)).toEqual([
      "All 14",
      "Open 2",
      "In progress 1",
      "Done 6",
      "Measuring 3",
      "Closed 2",
      "Due soon or overdue 1",
    ]);
    expect(buttonsIn(triggers[0])[0].name).toBe("Closed 2 Requests");
    expect(statusMenu(render({ project: "none" })).items.map((item) => item.words)[0]).toBe("All 10");
  });
});

describe("the toolbar's tools (#717)", () => {
  /** Each tool button after the status menu: its name, its glyph and its native tooltip. */
  const toolsIn = (markup: string) =>
    [...markup.matchAll(/<button\b([^>]*)>(.*?)<\/button>/g)]
      .filter(([, tag]) => !/aria-haspopup="menu"/.test(tag))
      .map(([, tag, inner]) => ({
        name: /aria-label="([^"]*)"/.exec(tag)?.[1],
        glyph: /lucide-([\w-]+)/.exec(inner)?.[1],
        tooltip: /\btitle="([^"]*)"/.exec(tag)?.[1],
      }));

  it("draws each tool with a glyph of its own, the list's tools before the panes'", () => {
    const tools = toolsIn(render());
    expect(tools.map((tool) => tool.name)).toEqual([
      "Filter by title",
      "Add filter",
      "Display",
      "Hide preview",
      "Open list summary",
    ]);
    expect(new Set(tools.map((tool) => tool.glyph)).size).toBe(tools.length);
    // A214: the title filter is never a magnifier, which means workspace search.
    expect(tools[0].glyph).not.toMatch(/search/);
  });

  it("names each tool in a tooltip (the preview's carries its Space key in Arc's)", () => {
    const tools = toolsIn(render()).filter((tool) => tool.name !== "Hide preview");
    expect(tools.map((tool) => tool.tooltip)).toEqual(tools.map((tool) => tool.name));
  });
});
