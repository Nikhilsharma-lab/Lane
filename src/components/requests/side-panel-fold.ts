"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * #635: whether the Request side panel is folded, remembered per browser. Lane's first `localStorage` use (spec #631,
 * DESIGN.md 2026-12-14): nothing else may be kept there without a decision. The Request page and the Requests list
 * (#636) share this one key. Read through useSyncExternalStore with "open" on the server and in the hydrating render,
 * so the first paint matches the server's.
 */
export const SIDE_PANEL_KEY = "lane:request-side-panel";
const FOLDED = "folded";

const listeners = new Set<() => void>();
/** The fold while storage is disabled: it lasts only this page. */
let memory = false;

function read(): boolean {
  try {
    return window.localStorage.getItem(SIDE_PANEL_KEY) === FOLDED;
  } catch {
    // Storage disabled: the panel stays open, and a fold lasts only this page.
    return memory;
  }
}

function subscribe(change: () => void) {
  listeners.add(change);
  // Another tab folding it folds it here too.
  const onStorage = (event: StorageEvent) => {
    if (event.key === SIDE_PANEL_KEY) change();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(change);
    window.removeEventListener("storage", onStorage);
  };
}

export function setSidePanelFolded(folded: boolean) {
  memory = folded;
  try {
    if (folded) window.localStorage.setItem(SIDE_PANEL_KEY, FOLDED);
    else window.localStorage.removeItem(SIDE_PANEL_KEY);
  } catch {
    /* Storage disabled: `memory` holds it for this page. */
  }
  for (const listener of listeners) listener();
}

const serverOpen = () => false;

/** [folded, setFolded]: false on the server and in the hydrating render. */
export function useSidePanelFolded(): [boolean, (folded: boolean) => void] {
  const folded = useSyncExternalStore(subscribe, read, serverOpen);
  return [folded, useCallback((next: boolean) => setSidePanelFolded(next), [])];
}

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
