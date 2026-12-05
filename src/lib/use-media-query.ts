"use client";

import { startTransition, useEffect, useState, useSyncExternalStore } from "react";
import { afterPageLoad } from "./after-page-load";

/** Under 640px Lane's popups become the phone's bottom panel (polish bar §1), and so does the list's summary. */
export const PHONE_PANEL = "(max-width: 639.98px)";

type QueryStore = { subscribe: (change: () => void) => () => void; matches: () => boolean };
const stores = new Map<string, QueryStore>();

/** Whether a media query matches now, following its changes; false on the server and in the first render after it. */
export function useMediaQuery(query: string) {
  let store = stores.get(query);
  if (!store)
    stores.set(
      query,
      (store = {
        subscribe: (change) => {
          const list = window.matchMedia(query);
          list.addEventListener("change", change);
          return () => list.removeEventListener("change", change);
        },
        matches: () => window.matchMedia(query).matches,
      }),
    );
  return useSyncExternalStore(store.subscribe, store.matches, serverMatches);
}
const serverMatches = () => false;

/**
 * A media query for state that changes context above the page, as the sidebar's narrow-screen collapse does. False on
 * the server and in the hydrating render; the browser's answer comes once the page has loaded, in a transition, and
 * so does each change after it.
 *
 * useMediaQuery corrects a differing answer with a synchronous render right after hydration. When that changes context
 * above the page, React client-renders every Suspense boundary below that hasn't hydrated yet (a next/dynamic part) or
 * is still streaming in. On a phone the welcome card blinked to its loading placeholder and back (CLS 0.24, increment
 * 6's staging speed check, 2026-12-03). In a transition React hydrates such a boundary first, and after `load` none is
 * still streaming. The stylesheet lays the narrow screen out on its own until then.
 */
export function useMediaQueryInTransition(query: string) {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    let stop = () => {};
    const cancel = afterPageLoad(() => {
      stop = followMediaQuery(window.matchMedia(query), setMatches);
    });
    return () => {
      cancel();
      stop();
    };
  }, [query]);
  return matches;
}

/** The part of a MediaQueryList followMediaQuery uses. */
type QueryList = {
  readonly matches: boolean;
  addEventListener(type: "change", listener: () => void): void;
  removeEventListener(type: "change", listener: () => void): void;
};

/** Answers with the list's state now and on each change, always in a transition. Returns the way to stop. */
export function followMediaQuery(list: QueryList, answer: (matches: boolean) => void, transition = startTransition) {
  const update = () => transition(() => answer(list.matches));
  update();
  list.addEventListener("change", update);
  return () => list.removeEventListener("change", update);
}

/** The popups' and the summary's switch to the bottom panel. */
export const usePhonePanel = () => useMediaQuery(PHONE_PANEL);
