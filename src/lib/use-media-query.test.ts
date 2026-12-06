import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { followMediaQuery, useMediaQueryInTransition } from "./use-media-query";

/** A media query list that matches, with its change listeners exposed. */
function phoneList() {
  const listeners = new Set<() => void>();
  return {
    matches: true,
    addEventListener: (_: "change", listener: () => void) => void listeners.add(listener),
    removeEventListener: (_: "change", listener: () => void) => void listeners.delete(listener),
    change(matches: boolean) {
      this.matches = matches;
      for (const listener of listeners) listener();
    },
    listeners,
  };
}

/** Records each answer and whether it came inside the transition. */
function answers() {
  let inside = false;
  const seen: { matches: boolean; inTransition: boolean }[] = [];
  return {
    seen,
    set: (matches: boolean) => seen.push({ matches, inTransition: inside }),
    transition: (update: () => void) => {
      inside = true;
      update();
      inside = false;
    },
  };
}

describe("useMediaQueryInTransition", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("renders false on the server and in the hydrating render, even where the query matches", () => {
    // A phone: the browser would answer true. The first render must not ask it, so it matches the server's HTML.
    vi.stubGlobal("window", { matchMedia: () => phoneList() });
    function Probe() {
      return createElement("span", null, String(useMediaQueryInTransition("(max-width: 880px)")));
    }
    expect(renderToString(createElement(Probe))).toBe("<span>false</span>");
  });

  // Increment 6's staging speed check (2026-12-03): a synchronous update right after hydration made React client-render
  // the welcome card's next/dynamic boundary before it hydrated, so on a phone it blinked (CLS 0.24).
  it("settles on the browser's answer in a transition, never in a synchronous update", () => {
    const list = phoneList();
    const { seen, set, transition } = answers();
    followMediaQuery(list, set, transition);
    expect(seen).toEqual([{ matches: true, inTransition: true }]);
  });

  it("follows later changes in transitions too, until it stops", () => {
    const list = phoneList();
    const { seen, set, transition } = answers();
    const stop = followMediaQuery(list, set, transition);
    list.change(false);
    expect(seen.at(-1)).toEqual({ matches: false, inTransition: true });
    stop();
    expect(list.listeners.size).toBe(0);
  });
});
