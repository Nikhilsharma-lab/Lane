/**
 * #636 (spec #631, after Arc Pro Inbox triage and ScreenShell): which panes the Requests list shows, as a pure
 * function. The side panel docks beside the preview at a window of 1080px or more (`windowDocks`, ScreenShell's
 * rule). The preview shows beside the list while the list's area, Lane's main area less a docked panel, is wider than
 * 680px (Inbox triage's page rule); at 680px and below the list stands alone and opening a Request goes to its page.
 * Folding the preview (Space) folds the panel with it and gives a wide list today's one-line rows.
 */

/** The docked side panel's width (detail.module.css, `--space-1` × 80). */
export const SIDE_PANEL_WIDTH = 320;
/** The list's area must be wider than this for the preview to show beside it. */
export const PREVIEW_BESIDE_ABOVE = 680;

export type ListPanesInput = {
  /** Lane's main area, the list page's width; null before the browser has measured it. */
  width: number | null;
  /** The window is 1080px or wider (side-panel-fold.ts, PANEL_DOCKS). */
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
  /** The side panel: docked beside the preview, folded by ], in the popup (a window under 1080px), or none. */
  panel: "docked" | "folded" | "popup" | "none";
  /** Inbox triage's rows, or today's one-line rows with their property columns (the preview folded on a wide list). */
  rows: "triage" | "line";
};

export function listPanes({ width, windowDocks, previewFolded, panelFolded }: ListPanesInput): ListPanes {
  const docked = windowDocks && !panelFolded && !previewFolded;
  // Before the measure, the open layout the server draws: the stylesheet hides the preview on a narrow page.
  const beside = width === null || width - (docked ? SIDE_PANEL_WIDTH : 0) > PREVIEW_BESIDE_ABOVE;
  const preview = beside && !previewFolded;
  return {
    measured: width !== null,
    beside,
    preview,
    panel: !preview ? "none" : !windowDocks ? "popup" : panelFolded ? "folded" : "docked",
    rows: beside && previewFolded ? "line" : "triage",
  };
}
