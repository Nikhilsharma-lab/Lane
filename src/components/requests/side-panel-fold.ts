"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * #635, #636: the two folds Lane remembers per browser, its only `localStorage` use besides the theme and the beta
 * bar (spec #631, DESIGN.md 2026-12-14): nothing else may be kept there without a decision.
 * - The Request side panel's (]), shared by the Request page and the Requests list.
 * - The Requests list's preview (Space), the list's own.
 * Each is read through useSyncExternalStore with "open" on the server and in the hydrating render, so the first paint
 * matches the server's.
 */
export const SIDE_PANEL_KEY = "lane:request-side-panel";
export const PREVIEW_KEY = "lane:request-preview";
const FOLDED = "folded";

function foldStore(key: string) {
  const listeners = new Set<() => void>();
  /** The fold while storage is disabled: it lasts only this page. */
  let memory = false;

  function read(): boolean {
    try {
      return window.localStorage.getItem(key) === FOLDED;
    } catch {
      // Storage disabled: the pane stays open, and a fold lasts only this page.
      return memory;
    }
  }

  function subscribe(change: () => void) {
    listeners.add(change);
    // Another tab folding it folds it here too.
    const onStorage = (event: StorageEvent) => {
      if (event.key === key) change();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(change);
      window.removeEventListener("storage", onStorage);
    };
  }

  function set(folded: boolean) {
    memory = folded;
    try {
      if (folded) window.localStorage.setItem(key, FOLDED);
      else window.localStorage.removeItem(key);
    } catch {
      /* Storage disabled: `memory` holds it for this page. */
    }
    for (const listener of listeners) listener();
  }

  return { read, subscribe, set };
}

const sidePanel = foldStore(SIDE_PANEL_KEY);
const preview = foldStore(PREVIEW_KEY);
const serverOpen = () => false;

export const setSidePanelFolded = sidePanel.set;
export const readSidePanelFolded = sidePanel.read;

/** [folded, setFolded]: false on the server and in the hydrating render. */
export function useSidePanelFolded(): [boolean, (folded: boolean) => void] {
  const folded = useSyncExternalStore(sidePanel.subscribe, sidePanel.read, serverOpen);
  return [folded, useCallback((next: boolean) => sidePanel.set(next), [])];
}

/** #636: the Requests list's preview fold, [folded, setFolded]; false on the server and in the hydrating render. */
export function usePreviewFolded(): [boolean, (folded: boolean) => void] {
  const folded = useSyncExternalStore(preview.subscribe, preview.read, serverOpen);
  return [folded, useCallback((next: boolean) => preview.set(next), [])];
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
