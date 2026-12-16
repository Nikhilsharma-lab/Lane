"use client";

import { useSyncExternalStore } from "react";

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

/** A fold's hook, [folded, setFolded]: false on the server and in the hydrating render. */
function foldHook(store: ReturnType<typeof foldStore>) {
  return function useFolded(): [boolean, (folded: boolean) => void] {
    return [useSyncExternalStore(store.subscribe, store.read, serverOpen), store.set];
  };
}

/** The side panel's fold (]), shared by the Request page and the Requests list. */
export const useSidePanelFolded = foldHook(sidePanel);
/** #636: the Requests list's preview fold (Space). */
export const usePreviewFolded = foldHook(preview);
