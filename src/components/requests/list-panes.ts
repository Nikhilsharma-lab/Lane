/**
 * #636 (spec #631, after Arc Pro Inbox triage and ScreenShell): which panes the Requests list shows, as a pure
 * function. The preview shows beside the list while Lane's main area is wider than 680px (Inbox triage's page rule);
 * at 680px and below the list stands alone and opening a Request goes to its page. The side panel docks beside the
 * preview at a window of 1080px or more (`windowDocks`, ScreenShell's rule), but only where the list's area keeps
 * more than 680px beside it: where the window can't fit the list, the preview and the docked panel, the panel opens
 * in the popup and the preview stays (Nikhil, 2026-12-16). Folding the preview (Space) folds the panel with it and
 * gives a wide list today's one-line rows.
 */

/** The docked side panel's width (detail.module.css, `--space-1` × 80). */
export const SIDE_PANEL_WIDTH = 320;
/** The list's area must be wider than this for the preview to show beside it. */
export const PREVIEW_BESIDE_ABOVE = 680;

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
  // The panel docks only where the list keeps its area beside it; otherwise it opens in the popup and the preview
  // stays (Nikhil, 2026-12-16). It never takes the preview's place.
  const docks = windowDocks && (width === null || width - SIDE_PANEL_WIDTH > PREVIEW_BESIDE_ABOVE);
  return {
    measured: width !== null,
    beside,
    preview,
    panel: !preview ? "none" : !docks ? "popup" : panelFolded ? "folded" : "docked",
    rows: beside && previewFolded ? "line" : "triage",
  };
}
