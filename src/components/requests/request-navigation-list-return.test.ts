import { afterEach, expect, it, vi } from "vitest";
import { bindRequestNavigation, createRequestNavigation } from "./request-navigation";

afterEach(() => vi.unstubAllGlobals());

/** 2026-12-17: Back before the Request page loads has only the list's own history entry to say which row it opened. */
it("returns to the row the list's entry opened when Back comes before the Request page registers, once", () => {
  const stored = new Map<string, string>();
  const history = {
    state: { __NA: true, laneOpenedRow: "a" } as Record<string, unknown>,
    replaceState: vi.fn((state: Record<string, unknown>) => {
      history.state = state;
    }),
  };
  vi.stubGlobal("window", {
    history,
    sessionStorage: { setItem: (key: string, value: string) => stored.set(key, value) },
  });
  const controller = createRequestNavigation({ getView: vi.fn(), setView: vi.fn(), setDetailSession: vi.fn() });
  const detailPage = bindRequestNavigation(controller, {
    location: () => ({ pathname: "/requests/b", search: "" }),
    push: vi.fn(),
    replace: vi.fn(),
  });
  const back = (state: unknown) => Object.assign(new Event("popstate"), { state });
  const events = new EventTarget();
  const cleanup = controller.listenForHistory(events);

  events.dispatchEvent(back(history.state));
  expect(stored.get("lane:request-return-focus")).toBe("a");
  // The router's own fields stay; the mark is gone, so a later return to this entry moves focus nowhere.
  expect(history.state).toEqual({ __NA: true });
  stored.clear();
  events.dispatchEvent(back(history.state));
  expect(stored.size).toBe(0);

  // A loaded page knows its Request (previous and next may have moved it on), and wins; the mark is still used up.
  history.state = { __NA: true, laneOpenedRow: "a" };
  const loaded = vi.fn(() => stored.set("lane:request-return-focus", "b"));
  detailPage.onHistoryReturn(loaded);
  events.dispatchEvent(back(history.state));
  expect(loaded).toHaveBeenCalledOnce();
  expect(stored.get("lane:request-return-focus")).toBe("b");
  expect(history.state).toEqual({ __NA: true });
  cleanup();
});
