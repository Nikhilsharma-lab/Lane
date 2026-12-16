"use client";

import { useSyncExternalStore } from "react";

/**
 * #635, #636: whether the window is wide enough for the Request side panel to dock. Its folds are side-panel-fold.ts.
 */

/** The docked panel's width, Arc ScreenShell's default: the theme's `--lane-side-panel-width`, which the stylesheet
 * reads. Stated here for the list's arithmetic (list-panes.ts); side-panel-dock.test.ts holds the two together. */
export const SIDE_PANEL_WIDTH = 320;
/** Arc ScreenShell's rule: the side panel docks beside the page at a window this wide or wider. A media query can't
 * read a theme value, so detail.module.css writes this number in its dock rules; side-panel-dock.test.ts holds them. */
export const PANEL_DOCK_WIDTH = 1080;
export const PANEL_DOCKS = `(min-width: ${PANEL_DOCK_WIDTH}px)`;
const dockListeners = (change: () => void) => {
  const list = window.matchMedia(PANEL_DOCKS);
  list.addEventListener("change", change);
  return () => list.removeEventListener("change", change);
};
const docksNow = () => window.matchMedia(PANEL_DOCKS).matches;
// The server draws the docked panel; the stylesheet hides it below 1080px until the browser answers.
const serverDocks = () => true;

/** Whether the panel docks at this window's width. True on the server and in the hydrating render. */
export function usePanelDocks() {
  return useSyncExternalStore(dockListeners, docksNow, serverDocks);
}
