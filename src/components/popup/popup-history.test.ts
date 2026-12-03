import { describe, expect, it } from "vitest";
import { createPopupEntry, type PopupEntryEnvironment } from "./popup-history";

/** A tab's history as a browser keeps it: push drops the forward entries, back is asynchronous and ends in popstate. */
function tab() {
  const entries: unknown[] = [{ page: "/requests/a" }];
  const addresses = ["/requests/a"];
  let index = 0;
  const listeners = new Set<() => void>();
  const leaving = new Set<() => void>();
  const tasks: (() => void)[] = [];
  // Lane's own clock (performance.now()) and when the last move to another page started on it.
  let clock = 0;
  let navigationStartedAt = -Infinity;
  const environment: PopupEntryEnvironment = {
    history: {
      get state() {
        return entries[index];
      },
      pushState(state: unknown) {
        entries.splice(index + 1);
        addresses.splice(index + 1);
        entries.push(state);
        addresses.push(addresses[index]);
        index += 1;
      },
      replaceState(state: unknown) {
        entries[index] = state;
      },
      back() {
        tasks.push(() => {
          if (index === 0) return;
          index -= 1;
          listeners.forEach((listener) => listener());
        });
      },
    },
    onPopState(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    onLeave(listener) {
      leaving.add(listener);
      return () => leaving.delete(listener);
    },
    defer(task) {
      tasks.push(task);
    },
    navigationStartedAt: () => navigationStartedAt,
    now: () => clock,
    address: () => addresses[index],
  };
  return {
    environment,
    /** Runs the oldest queued task (a timer or a history traversal). */
    runNext() {
      tasks.shift()?.();
    },
    /** Runs everything queued (timers and history traversals) until nothing is left. */
    settle() {
      while (tasks.length) tasks.shift()!();
    },
    /** The person presses the browser's or phone's Back. */
    pressBack() {
      environment.history.back();
      this.settle();
    },
    /** The browser starts leaving the page on its own: reload, the address bar, a bookmark (beforeunload). */
    leave() {
      leaving.forEach((listener) => listener());
    },
    /** A move to another page starts: a link, a router push. */
    navigate() {
      clock += 1;
      navigationStartedAt = clock;
    },
    /** Time passes. */
    wait(ms: number) {
      clock += ms;
    },
    get entries() {
      return entries.slice();
    },
    get index() {
      return index;
    },
  };
}

describe("a phone panel's history entry", () => {
  it("adds one entry while open, so Back closes the panel and stays on the page", () => {
    const browser = tab();
    const hold = createPopupEntry("panel", browser.environment);
    let closedByBack = 0;
    const release = hold(() => {
      closedByBack += 1;
    });
    expect(browser.entries).toHaveLength(2);
    browser.pressBack();
    expect(closedByBack).toBe(1);
    release();
    browser.settle();
    expect(browser.index).toBe(0);
    expect(browser.environment.history.state).toEqual({ page: "/requests/a" });
  });

  it("takes its entry back off when the panel closes another way", () => {
    const browser = tab();
    const release = createPopupEntry("panel", browser.environment)(() => {});
    release();
    browser.settle();
    expect(browser.index).toBe(0);
  });

  it("keeps one entry, and the panel open, when its effect runs again at once (React's Strict Mode, a remount)", () => {
    const browser = tab();
    const hold = createPopupEntry("panel", browser.environment);
    let closedByBack = 0;
    const first = hold(() => {
      closedByBack += 1;
    });
    first();
    hold(() => {
      closedByBack += 1;
    });
    browser.settle();
    // The released run's step back must not land: that popped the live entry and closed the panel ("Is it live?" on a
    // phone vanished as it opened) and left a stray entry that turned the next Back into a no-op.
    expect(closedByBack).toBe(0);
    expect(browser.entries).toHaveLength(2);
    expect(browser.index).toBe(1);
    // One Back closes it; the next leaves the page.
    browser.pressBack();
    expect(closedByBack).toBe(1);
  });

  it("keeps one entry when the panel is remounted in the same place as it opens", () => {
    const browser = tab();
    let closedByBack = 0;
    createPopupEntry("same-place", browser.environment)(() => {})();
    createPopupEntry(
      "same-place",
      browser.environment,
    )(() => {
      closedByBack += 1;
    });
    browser.settle();
    expect(browser.entries).toHaveLength(2);
    browser.pressBack();
    expect(closedByBack).toBe(1);
  });

  it("opened again while the last close's step back is still on its way, stays open with its own entry", () => {
    const browser = tab();
    const hold = createPopupEntry("panel", browser.environment);
    let closedByBack = 0;
    hold(() => {})();
    browser.runNext(); // the release's timer: it steps back, and the browser has yet to get there
    hold(() => {
      closedByBack += 1;
    });
    browser.settle();
    expect(closedByBack).toBe(0);
    expect(browser.environment.history.state).toEqual({ lanePopup: "panel" });
    browser.pressBack();
    expect(closedByBack).toBe(1);
    expect(browser.environment.history.state).toEqual({ lanePopup: "panel" });
  });

  it("still takes its entry off when Next.js has rewritten that entry's state, dropping the panel's mark", () => {
    const browser = tab();
    const hold = createPopupEntry("panel", browser.environment);
    let closedByBack = 0;
    const first = hold(() => {
      closedByBack += 1;
    });
    // A navigation's late commit replaces the top entry's state with the router's own (Next.js does this).
    browser.environment.history.replaceState({ router: "/requests/a" }, "");
    first();
    const second = hold(() => {
      closedByBack += 1;
    });
    browser.settle();
    expect(browser.entries).toHaveLength(2);
    second();
    browser.settle();
    expect(closedByBack).toBe(0);
    expect(browser.index).toBe(0);
  });

  it("leaves history alone when it closes with a move to another page, the entry becoming the page's own", () => {
    const browser = tab();
    const release = createPopupEntry("panel", browser.environment)(() => {});
    browser.navigate();
    release();
    browser.settle();
    expect(browser.index).toBe(1);
    expect(browser.environment.history.state).toEqual({ page: "/requests/a" });
  });

  it("steps back when it closes soon after a move that came before it opened", () => {
    const browser = tab();
    // The sidebar's All Requests, then at once a Pick up whose confirmation is a phone panel, then Cancel.
    browser.navigate();
    browser.wait(300);
    const release = createPopupEntry("panel", browser.environment)(() => {});
    browser.wait(300);
    release();
    browser.settle();
    // The panel's entry goes: a stray copy of the page there made Back stay on it once.
    expect(browser.index).toBe(0);
    expect(browser.environment.history.state).toEqual({ page: "/requests/a" });
  });

  it("steps back when it closes well after a move that started while it was open", () => {
    const browser = tab();
    const release = createPopupEntry("panel", browser.environment)(() => {});
    browser.navigate();
    browser.wait(5_000);
    release();
    browser.settle();
    expect(browser.index).toBe(0);
  });

  it("leaves history alone when the tab starts reloading before its step back runs", () => {
    const browser = tab();
    const release = createPopupEntry("panel", browser.environment)(() => {});
    // "Not yet" closes "Is it live?" and the reload starts before the release's timer: a step back now cancelled the
    // reload (net::ERR_ABORTED). The page that loads next is the same address; its entry stays.
    release();
    browser.leave();
    browser.settle();
    expect(browser.index).toBe(1);
  });

  it("still steps back when the tab started leaving while it was open, and stayed", () => {
    const browser = tab();
    const release = createPopupEntry("panel", browser.environment)(() => {});
    // A beforeunload the person answered by staying; only a step back already waiting when the tab starts leaving goes.
    browser.leave();
    release();
    browser.settle();
    expect(browser.index).toBe(0);
  });
});
