"use client";

import { useSyncExternalStore } from "react";

/**
 * #635, #636: whether the window is wide enough for the Request side panel to dock. Its folds are side-panel-fold.ts.
 */

/** Arc ScreenShell's rule: the side panel docks beside the page at a window of 1080px or more. */
export const PANEL_DOCKS = "(min-width: 1080px)";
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
