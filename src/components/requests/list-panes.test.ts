import { describe, expect, it } from "vitest";
import { listPanes } from "./list-panes";

const open = { previewFolded: false, panelFolded: false };

// #636 (spec #631): which of the list, the preview and the side panel show, by Lane's main area (`width`) and the
// window's 1080px dock rule. The widths are the main area a 256px sidebar leaves at each window.
describe("listPanes", () => {
  it("shows all three panes at 1440 and 1280", () => {
    for (const width of [1168, 1008])
      expect(listPanes({ width, windowDocks: true, ...open })).toEqual({
        measured: true,
        beside: true,
        preview: true,
        panel: "docked",
        rows: "triage",
      });
  });

  it("shows the list and the preview at 1024 and 768, the panel in the popup", () => {
    for (const width of [752, 700])
      expect(listPanes({ width, windowDocks: false, ...open })).toMatchObject({
        beside: true,
        preview: true,
        panel: "popup",
        rows: "triage",
      });
  });

  it("stands the list alone once its area is 680px or narrower, with Triage rows", () => {
    expect(listPanes({ width: 680, windowDocks: false, ...open })).toMatchObject({
      beside: false,
      preview: false,
      panel: "none",
      rows: "triage",
    });
    expect(listPanes({ width: 374, windowDocks: false, ...open })).toMatchObject({ beside: false, rows: "triage" });
  });

  it("counts a docked panel out of the list's area", () => {
    // A 1100px window: 844px of main area, 524px once the panel docks.
    expect(listPanes({ width: 844, windowDocks: true, ...open })).toMatchObject({ beside: false, panel: "none" });
    expect(listPanes({ width: 1001, windowDocks: true, ...open })).toMatchObject({ beside: true, panel: "docked" });
    expect(listPanes({ width: 1000, windowDocks: true, ...open })).toMatchObject({ beside: false });
    // Folded, the panel takes no room, so the preview has it.
    expect(listPanes({ width: 844, windowDocks: true, previewFolded: false, panelFolded: true })).toMatchObject({
      beside: true,
      preview: true,
      panel: "folded",
    });
  });

  it("folds the panel with the preview, and gives a wide list today's one-line rows", () => {
    expect(listPanes({ width: 1168, windowDocks: true, previewFolded: true, panelFolded: false })).toEqual({
      measured: true,
      beside: true,
      preview: false,
      panel: "none",
      rows: "line",
    });
    // A narrow list keeps Triage rows whatever the fold says.
    expect(listPanes({ width: 374, windowDocks: false, previewFolded: true, panelFolded: false })).toMatchObject({
      rows: "triage",
    });
  });

  it("draws the open layout before the browser has measured, as the server does", () => {
    expect(listPanes({ width: null, windowDocks: true, ...open })).toEqual({
      measured: false,
      beside: true,
      preview: true,
      panel: "docked",
      rows: "triage",
    });
  });
});
