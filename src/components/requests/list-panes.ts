/**
 * #636 (spec #631, after Arc Pro Inbox triage and ScreenShell): which panes the Requests list shows, as a pure
 * function. The preview shows beside the list while Lane's main area is wider than 680px (Inbox triage's page rule);
 * at 680px and below the list stands alone and opening a Request goes to its page. The side panel docks beside the
 * preview at a window of 1080px or more (`windowDocks`, ScreenShell's rule), but only where the preview's reading
 * column keeps 420px beside it (spec #715, #691; it replaced the 2026-12-16 clause, "more than 680px beside it"):
 * a list area of at least 1141px, a 1417 window with the default sidebar, or 1280 with it folded. Elsewhere the panel
 * opens in the popup and the preview stays. Folding the preview (Space) folds the panel with it and gives a wide list
 * today's one-line rows.
 */

import { SIDE_PANEL_WIDTH } from "./side-panel-dock";

/** The list's area must be wider than this for the preview to show beside it. */
export const PREVIEW_BESIDE_ABOVE = 680;
/** The narrowest reading column the preview keeps beside a docked panel (#691). */
export const PREVIEW_COLUMN_FLOOR = 420;
/** The list's width beside the preview: `--request-list-width` in data-table-toolbar.module.css, which
 * side-panel-dock.test.ts holds to this. */
export const LIST_WIDTH = 360;
/** The preview's own width around its reading column, as its stylesheets draw it: the body's `--space-6` (20px) on
 * each side (`.peekBody`, detail.module.css) and the panel's 1px edge (`.panel`, request-peek.module.css). Chromium
 * measured the same 41px (#715 review); an overlay scrollbar takes none. */
export const PREVIEW_PADDING = 41;
/** The list's area the docked panel needs: 1141px. */
export const PANEL_DOCKS_FROM = PREVIEW_COLUMN_FLOOR + LIST_WIDTH + SIDE_PANEL_WIDTH + PREVIEW_PADDING;

export type ListPanesInput = {
  /** Lane's main area, the list page's width; null before the browser has measured it. */
  width: number | null;
  /** The window is 1080px or wider (side-panel-dock.ts, PANEL_DOCKS). */
  windowDocks: boolean;
  /** The preview's fold, the list's own (Space). */
  previewFolded: boolean;
  /** The side panel's fold, shared with the Request page (]). */
  panelFolded: boolean;
};

export type ListPanes = {
  /** The browser has measured the list; until then this is the server's layout, and CSS holds it to the width. */
  measured: boolean;
  /** The list's area is wide enough for the preview beside it. Otherwise a click or Enter opens the Request page. */
  beside: boolean;
  /** The preview shows (beside, and not folded). The list summary and an empty list still take its place. */
  preview: boolean;
  /** The side panel: docked beside the preview, folded by ], in the popup (where it can't dock), or none. */
  panel: "docked" | "folded" | "popup" | "none";
  /** Inbox triage's rows, or today's one-line rows with their property columns (the preview folded on a wide list). */
  rows: "triage" | "line";
};

export function listPanes({ width, windowDocks, previewFolded, panelFolded }: ListPanesInput): ListPanes {
  // Before the measure, the open layout the server draws: the stylesheet hides the preview on a narrow page, and
  // the docked panel where the three panes don't fit.
  const beside = width === null || width > PREVIEW_BESIDE_ABOVE;
  const preview = beside && !previewFolded;
  // The panel docks only where the preview keeps its 420px column; otherwise it opens in the popup and the preview
  // stays (#691). It never takes the preview's place.
  const docks = windowDocks && (width === null || width >= PANEL_DOCKS_FROM);
  return {
    measured: width !== null,
    beside,
    preview,
    panel: !preview ? "none" : !docks ? "popup" : panelFolded ? "folded" : "docked",
    rows: beside && previewFolded ? "line" : "triage",
  };
}
