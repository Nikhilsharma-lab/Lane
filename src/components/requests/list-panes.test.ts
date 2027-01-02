import { describe, expect, it } from "vitest";
import { listPanes } from "./list-panes";

const open = { previewFolded: false, panelFolded: false };

// #636 (spec #631): which of the list, the preview and the side panel show, by Lane's main area (`width`) and the
// window's 1080px dock rule. The widths are the list's area Chromium measured at each window with the default 256px
// sidebar (1440: 1164, 1417: 1141, 1416: 1140, 1366: 1090, 1280: 1004, 1256: 980, 1080: 804, 1079: 803); folded, the
// sidebar leaves 1280: 1260. Spec #715 (#691, #720): the panel docks only where the preview's reading column keeps
// 420px, a list area of at least 1141px (the 360px list, the 320px panel and the preview's 41px of padding beside it).
describe("listPanes", () => {
  it("docks the panel beside the preview from 1417, at 1440, and at 1280 with the sidebar folded", () => {
    for (const width of [1141, 1164, 1260])
      expect(listPanes({ width, windowDocks: true, ...open })).toEqual({
        measured: true,
        beside: true,
        preview: true,
        panel: "docked",
        rows: "triage",
      });
  });

  it("keeps the preview and opens the panel in the popup at 1079, 1080, 1256, 1280, 1366 and 1416", () => {
    for (const [width, windowDocks] of [
      [803, false],
      [804, true],
      [980, true],
      [1004, true],
      [1090, true],
      [1140, true],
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

  it("docks the panel only where the list's area is at least 1141px, so the preview's column keeps 420px", () => {
    expect(listPanes({ width: 1141, windowDocks: true, ...open })).toMatchObject({ preview: true, panel: "docked" });
    expect(listPanes({ width: 1140, windowDocks: true, ...open })).toMatchObject({ preview: true, panel: "popup" });
    expect(listPanes({ width: 1141, windowDocks: true, previewFolded: false, panelFolded: true })).toMatchObject({
      preview: true,
      panel: "folded",
    });
    expect(listPanes({ width: 1141, windowDocks: false, ...open })).toMatchObject({ preview: true, panel: "popup" });
  });

  it("never gives the panel width when no preview shows", () => {
    for (const windowDocks of [true, false]) {
      expect(listPanes({ width: 680, windowDocks, ...open })).toMatchObject({ beside: false, panel: "none" });
      expect(listPanes({ width: 1164, windowDocks, previewFolded: true, panelFolded: false })).toMatchObject({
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
    expect(listPanes({ width: 1164, windowDocks: true, previewFolded: true, panelFolded: false })).toEqual({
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
