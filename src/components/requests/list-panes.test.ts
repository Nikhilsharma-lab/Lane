import { describe, expect, it } from "vitest";
import { listPanes } from "./list-panes";

const open = { previewFolded: false, panelFolded: false };

// #636 (spec #631): which of the list, the preview and the side panel show, by Lane's main area (`width`) and the
// window's 1080px dock rule. The widths are the main area a 256px sidebar and the page's gutter leave at each window
// (1440: 1168, 1280: 1008, 1256: 984, 1080: 808, 1079: 807).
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

  it("keeps the preview and opens the panel in the popup at 1079, 1080 and 1256, where all three don't fit", () => {
    for (const [width, windowDocks] of [
      [807, false],
      [808, true],
      [984, true],
    ] as const)
      for (const panelFolded of [false, true])
        expect(listPanes({ width, windowDocks, previewFolded: false, panelFolded })).toEqual({
          measured: true,
          beside: true,
          preview: true,
          panel: "popup",
          rows: "triage",
        });
  });

  it("docks the panel only where the list's area keeps more than 680px beside it", () => {
    expect(listPanes({ width: 1001, windowDocks: true, ...open })).toMatchObject({ preview: true, panel: "docked" });
    expect(listPanes({ width: 1000, windowDocks: true, ...open })).toMatchObject({ preview: true, panel: "popup" });
    expect(listPanes({ width: 1001, windowDocks: true, previewFolded: false, panelFolded: true })).toMatchObject({
      preview: true,
      panel: "folded",
    });
  });

  it("never gives the panel width when no preview shows", () => {
    for (const windowDocks of [true, false]) {
      expect(listPanes({ width: 680, windowDocks, ...open })).toMatchObject({ beside: false, panel: "none" });
      expect(listPanes({ width: 1168, windowDocks, previewFolded: true, panelFolded: false })).toMatchObject({
        preview: false,
        panel: "none",
      });
    }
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
