import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LIST_WIDTH } from "./list-panes";
import { PANEL_DOCK_WIDTH, PANEL_DOCKS, SIDE_PANEL_WIDTH } from "./side-panel-dock";

// #635, #636: the side panel's 320px width and its 1080px dock width each have one source. The width is the theme's
// `--lane-side-panel-width`, which the stylesheet reads and side-panel-dock.ts states for the list's arithmetic; the
// dock width is side-panel-dock.ts's, which a media query can't read, so the stylesheet writes it and this holds it.
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const theme = read("../../styles/theme.css");
const bridge = read("../../styles/theme-bridge.css");
const detail = read("./detail.module.css");
const layout = read("./tasks/data-table-toolbar.module.css");

describe("the side panel's sizes", () => {
  it("docks at the width the theme gives it, which the stylesheet reads", () => {
    expect(theme).toMatch(new RegExp(`--lane-side-panel-width: ${SIDE_PANEL_WIDTH}px;`));
    expect(bridge).toContain("--side-panel-width: var(--lane-side-panel-width);");
    const panel = detail.match(/\.panel \{[^}]*display: block;[^}]*\}/)?.[0] ?? "";
    expect(panel).toContain("width: var(--side-panel-width);");
  });

  it("docks from one window width, which the stylesheet's dock rules write", () => {
    expect(PANEL_DOCKS).toBe(`(min-width: ${PANEL_DOCK_WIDTH}px)`);
    // Every window rule this wide in the Request's stylesheet is the dock rule, or just under it.
    const wide = [...detail.matchAll(/@media \((min|max)-width: ([\d.]+)px\)/g)]
      .map(([, side, px]) => [side, Number(px)] as const)
      .filter(([, px]) => px > 900);
    expect(wide.length).toBeGreaterThan(0);
    for (const [side, px] of wide) expect(px).toBe(side === "min" ? PANEL_DOCK_WIDTH : PANEL_DOCK_WIDTH - 0.02);
  });

  it("sets the list beside the preview at the width the list's dock arithmetic counts (#720)", () => {
    // Lane's --space-1 is 4px, so the stylesheet's 90 of them is the list's 360px.
    expect(theme).toContain("--spacing: 0.25rem;");
    expect(theme).toContain("--lane-space-1: calc(var(--spacing) * 1);");
    expect(layout).toContain(`--request-list-width: calc(var(--space-1) * ${LIST_WIDTH / 4});`);
  });
});
