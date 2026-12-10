import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { bindRequestNavigation, createRequestNavigation, useRequestNavigation } from "./request-navigation";
import {
  RequestListViewProvider,
  planListUrlSync,
  useListViewSnapshot,
  useSetRequestListView,
  type DetailSessionPatch,
  type ListViewState,
} from "./list-view-state";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
afterEach(() => vi.unstubAllGlobals());
/** #275: the fixture's order, grouping and folded group, as every list address it writes carries them. */
const DISPLAY = "order=oldest&group=project&folded=none";
const DEFAULTS = { ordering: "newest", grouping: "status", collapsedGroups: [], foldedFollowUps: [], shownCounts: {} };

function workspace(pathname = "/") {
  let view: ListViewState = {
    title: "",
    status: "open",
    project: "none",
    shownCounts: { "project:none": 75 },
    columnVisibility: { submittedBy: true },
    localFilters: [
      { id: "title", value: "checkout" },
      { id: "requestType", value: "bug" },
    ],
    ordering: "oldest",
    grouping: "project",
    collapsedGroups: ["project:none"],
    foldedFollowUps: [],
  };
  const original = view;
  let session: DetailSessionPatch = { sequence: { ids: ["a", "b"], openedId: "a" } };
  const push = vi.fn(),
    replace = vi.fn();
  const controller = createRequestNavigation({
    getView: () => view,
    setView: (next) => {
      view = typeof next === "function" ? next(view) : next;
    },
    setDetailSession: (patch) => {
      session = { ...session, ...patch };
    },
  });
  const browser = { location: () => ({ pathname, search: "" }), push, replace };
  return {
    original,
    view: () => view,
    session: () => session,
    controller,
    sidebar: bindRequestNavigation(controller, browser),
    palette: bindRequestNavigation(controller, browser),
    push,
    replace,
  };
}

describe("workspace Requests navigation", () => {
  it("reselects the current Project from either caller by resetting only how many each group shows", () => {
    for (const source of ["sidebar", "palette"] as const) {
      const app = workspace();
      app[source].selectList({ project: "none" });
      expect(app.view()).toEqual({ ...app.original, shownCounts: {} });
      expect(app.push).not.toHaveBeenCalled();
      expect(app.replace).not.toHaveBeenCalled();
    }
  });

  it("shares cancellation across caller bindings and consumes only the latest Request's arrival", () => {
    const app = workspace();
    const searchStillCurrent = app.sidebar.continuation();
    app.sidebar.open("/requests/a");
    app.palette.open("/requests/b");
    const focus = vi.fn();
    expect(searchStillCurrent()).toBe(false);
    expect(app.sidebar.arrive("a", focus)).toBe(false);
    expect(focus).not.toHaveBeenCalled();
    expect(app.palette.arrive("b", focus)).toBe(true);
    expect(focus).toHaveBeenCalledExactlyOnceWith(null);
    expect(app.sidebar.arrive("b", focus)).toBe(false);
    expect(app.view()).toBe(app.original);
    expect(app.session()).toEqual({ sequence: null, focusTitleOnArrival: false, focusOnArrival: null });
  });

  it("leaves in-place URL writing to the existing pending-mutation mirror", () => {
    const app = workspace();
    app.palette.selectList({ status: "done" });
    const input = { search: "", seen: "", written: null, current: app.view(), pathname: "/", locationSearch: "" };
    expect(planListUrlSync({ ...input, hold: true })).toEqual({ seen: "" });
    expect(planListUrlSync({ ...input, hold: false })).toEqual({
      seen: "",
      write: `/?status=done&project=none&${DISPLAY}`,
    });
    expect(app.push).not.toHaveBeenCalled();
    expect(app.replace).not.toHaveBeenCalled();
  });

  it("keeps a newer Project choice when the earlier list route arrives late", () => {
    const app = workspace("/requests/a");
    app.sidebar.open("/?project=named");
    const list = bindRequestNavigation(app.controller, {
      location: () => ({ pathname: "/", search: "?project=named" }),
      push: app.push,
      replace: app.replace,
    });
    list.selectList({ project: "none" });
    const input = {
      search: "project=named",
      seen: null,
      written: null,
      hold: false,
      pathname: "/",
      locationSearch: "?project=named",
    };
    expect(app.controller.planListUrl(input)).toEqual({ seen: "project=named", write: `/?project=none&${DISPLAY}` });
    expect(app.view()).toMatchObject({ status: "all", project: "none" });
    expect(app.view().shownCounts).toEqual({});
    // A list link off the list keeps the list's display (#275).
    expect(app.push).toHaveBeenCalledExactlyOnceWith(`/?project=named&${DISPLAY}`);
    expect(app.replace).not.toHaveBeenCalled();
  });

  it("does not restore the old list URL when a held mutation settles during Inbox navigation", () => {
    const app = workspace();
    app.sidebar.selectList({ status: "open", project: "named", savedView: "saved" });
    const input = { search: "", seen: "", written: null, pathname: "/", locationSearch: "" };
    expect(app.controller.planListUrl({ ...input, hold: true })).toEqual({ seen: "" });
    const event = {
      defaultPrevented: false,
      button: 0,
      metaKey: false,
      ctrlKey: false,
      shiftKey: false,
      altKey: false,
      currentTarget: {},
      preventDefault: vi.fn(),
    };
    app.sidebar.followLink(event, "/inbox");
    expect(app.push).toHaveBeenCalledExactlyOnceWith("/inbox");
    // The action can settle before the router changes the address bar. A
    // replaceState here restores the Requests route over the newer Inbox push.
    expect(app.controller.planListUrl({ ...input, hold: false })).toEqual({ seen: "" });
    expect(app.view()).toMatchObject({ status: "open", project: "named", savedView: "saved" });
  });

  it("keeps the pending route through late preview cleanup, but lets a newer list choice supersede it", () => {
    const app = workspace();
    app.sidebar.previewChanged("a");
    app.sidebar.selectList({ project: "named", savedView: "saved" });
    app.sidebar.open("/inbox");
    // The old list can commit its filtered-out preview after the route intent.
    app.sidebar.previewChanged(null);
    const input = { search: "", seen: "", written: null, pathname: "/", locationSearch: "", hold: false };
    expect(app.controller.planListUrl(input)).toEqual({ seen: "" });
    app.palette.selectList({ project: "none" });
    expect(app.replace).toHaveBeenCalledExactlyOnceWith("/");
    expect(app.controller.planListUrl(input)).toEqual({ seen: "", write: `/?status=open&project=none&${DISPLAY}` });
  });

  it("resumes external list restoration after native history supersedes a pending route", () => {
    const app = workspace(),
      events = new EventTarget();
    const cleanup = app.controller.listenForHistory(events);
    app.sidebar.open("/inbox");
    app.palette.invalidate(); // Presentation/focus cancellation does not cancel the router's push.
    const input = {
      search: "project=named",
      seen: "",
      written: null,
      pathname: "/",
      locationSearch: "?project=named",
      hold: false,
    };
    expect(app.controller.planListUrl(input)).toEqual({ seen: "project=named" });
    events.dispatchEvent(new Event("popstate"));
    expect(app.controller.planListUrl(input)).toEqual({
      seen: "project=named",
      adopt: { status: "all", project: "named", title: "", ...DEFAULTS },
    });
    cleanup();
  });

  it("holds a newer choice through loading and delayed router-query updates", () => {
    const app = workspace();
    app.sidebar.selectList({ status: "all", project: "all" });
    app.sidebar.invalidate(); // Opening Search cancels delayed focus, not the chosen list context.
    const input = {
      seen: null,
      written: null,
      pathname: "/",
      hold: true,
      search: "",
      locationSearch: "?project=named",
    };
    expect(app.controller.planListUrl(input)).toEqual({ seen: "" });
    // The router can deliver the older query after the newer choice, and
    // acknowledge the eventual mirror write after the address bar does.
    expect(app.controller.planListUrl({ ...input, search: "project=named" })).toEqual({ seen: "project=named" });
    expect(app.controller.planListUrl({ ...input, search: "project=named", hold: false })).toEqual({
      seen: "project=named",
      write: `/?${DISPLAY}`,
    });
    expect(
      app.controller.planListUrl({ ...input, search: "project=named", locationSearch: `?${DISPLAY}`, hold: false }),
    ).toEqual({ seen: "project=named" });
    expect(app.view().project).toBe("all");
    expect(app.push).not.toHaveBeenCalled();
    expect(app.replace).not.toHaveBeenCalled();
  });

  it("accepts external list context after acknowledgement and browser history", () => {
    const app = workspace();
    const input = {
      seen: null,
      written: null,
      pathname: "/",
      hold: false,
      search: `status=open&${DISPLAY}`,
      locationSearch: `?status=open&${DISPLAY}`,
    };
    app.sidebar.selectList({ project: "all" });
    expect(app.controller.planListUrl(input)).toEqual({ seen: `status=open&${DISPLAY}` });
    const external = { ...input, search: "project=named", locationSearch: "?project=named" };
    expect(app.controller.planListUrl(external)).toEqual({
      seen: "project=named",
      adopt: { status: "all", project: "named", title: "", ...DEFAULTS },
    });
    app.sidebar.selectList({ project: "none" });
    const events = new EventTarget();
    const cleanup = app.controller.listenForHistory(events);
    events.dispatchEvent(new Event("popstate"));
    expect(app.controller.planListUrl(external)).toEqual({
      seen: "project=named",
      adopt: { status: "all", project: "named", title: "", ...DEFAULTS },
    });
    cleanup();
  });

  it("reopens the same list from another page with each group's expansion from memory (#275)", () => {
    const app = workspace("/inbox");
    app.sidebar.selectList({ status: "open", project: "none" });
    expect(app.view().shownCounts).toEqual({ "project:none": 75 });
    expect(app.push).toHaveBeenCalledExactlyOnceWith(`/?status=open&project=none&${DISPLAY}&shown=none.75`);
  });

  it("pushes off-list selection once with the retained context and display (#275)", () => {
    const app = workspace("/requests/a");
    app.palette.selectList({ project: "all" });
    expect(app.push).toHaveBeenCalledExactlyOnceWith("/?status=open&order=oldest&group=project&folded=none");
    expect(app.replace).not.toHaveBeenCalled();
  });

  it("supersedes a pending detail route while the browser still shows the list", () => {
    const app = workspace();
    app.sidebar.open("/requests/a");
    app.palette.selectList({ project: "all" });
    // Cancel the outstanding transition without adding a history entry or writing the new context early.
    expect(app.replace).toHaveBeenCalledExactlyOnceWith("/");
    expect(app.view().project).toBe("all");
    expect(app.sidebar.arrive("a", vi.fn())).toBe(false);
  });

  it("binds separate real consumers to the provider's one event-time view and generation", () => {
    const callers: ReturnType<typeof useRequestNavigation>[] = [];
    let read: ReturnType<typeof useListViewSnapshot> = null;
    let set: ReturnType<typeof useSetRequestListView> | undefined;
    function Caller() {
      callers.push(useRequestNavigation());
      read = useListViewSnapshot();
      set = useSetRequestListView();
      return null;
    }
    renderToStaticMarkup(createElement(RequestListViewProvider, null, createElement(Caller), createElement(Caller)));
    vi.stubGlobal("window", { location: { pathname: "/", search: "" } });
    set!((current) => ({ ...current, shownCounts: { "status:open": 100 } }));
    const staleSearch = callers[0].continuation();
    callers[1].selectList({ project: "none" });
    callers[0].selectList({ status: "done" });
    expect(read!()).toMatchObject({ project: "none", status: "done" });
    expect(read!().shownCounts).toEqual({});
    expect(staleSearch()).toBe(false);
  });

  it.each([
    { metaKey: true },
    { ctrlKey: true },
    { shiftKey: true },
    { altKey: true },
    { button: 1 },
    { defaultPrevented: true },
    { currentTarget: { target: "_blank" } },
    { currentTarget: { target: "named-window" } },
    { currentTarget: { hasAttribute: () => true } },
  ])("leaves native or prevented activation untouched: %j", (override) => {
    const app = workspace();
    const current = app.sidebar.continuation();
    const event = {
      defaultPrevented: false,
      button: 0,
      metaKey: false,
      ctrlKey: false,
      shiftKey: false,
      altKey: false,
      currentTarget: {},
      preventDefault: vi.fn(),
      ...override,
    };
    expect(app.sidebar.followLink(event, "/requests/a")).toBe(false);
    expect(app.view()).toBe(app.original);
    expect(current()).toBe(true);
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(app.push).not.toHaveBeenCalled();
    expect(app.replace).not.toHaveBeenCalled();
  });

  it("gives an ordinary real link one routing owner and search arrival", () => {
    const app = workspace();
    const event = {
      defaultPrevented: false,
      button: 0,
      metaKey: false,
      ctrlKey: false,
      shiftKey: false,
      altKey: false,
      currentTarget: { target: "_self" },
      preventDefault: vi.fn(),
    };
    expect(app.sidebar.followLink(event, "/requests/a")).toBe(true);
    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(app.push).toHaveBeenCalledExactlyOnceWith("/requests/a");
    expect(app.session()).toMatchObject({ sequence: null, focusTitleOnArrival: true });
  });

  it("keeps J/K replacement history and settles the intended sequence on arrival", () => {
    const app = workspace("/requests/a");
    app.sidebar.replaceDetail("b", { sequence: { ids: ["a", "b"], openedId: "b", leavingId: "a" }, button: "next" });
    expect(app.replace).toHaveBeenCalledExactlyOnceWith("/requests/b", { scroll: false });
    expect(app.push).not.toHaveBeenCalled();
    const focus = vi.fn();
    app.sidebar.arrive("b", focus);
    expect(focus).toHaveBeenCalledExactlyOnceWith("next");
    expect(app.session().sequence).toEqual({ ids: ["a", "b"], openedId: "b" });
  });

  it("does not reload a Request already displayed", () => {
    const app = workspace("/requests/a");
    expect(app.sidebar.open("/requests/a")).toBe(false);
    expect(app.push).not.toHaveBeenCalled();
    expect(app.sidebar.arrive("a", vi.fn())).toBe(false);
  });

  it("cancels search-close focus on newer navigation and on its surface cleanup", () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => frames.push(fn));
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    const app = workspace(),
      focus = vi.fn();
    app.sidebar.deferFocus(focus);
    app.palette.open("/requests/a");
    frames[0](0);
    const cancel = app.sidebar.deferFocus(focus);
    cancel();
    frames[1](0);
    expect(focus).not.toHaveBeenCalled();
    app.sidebar.deferFocus(focus);
    frames[2](0);
    expect(focus).toHaveBeenCalledOnce();
  });

  it("keeps unchanged preview work but cancels deferred focus across replacement and close", () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => frames.push(fn));
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    const app = workspace(),
      focus = vi.fn();
    app.sidebar.previewChanged("a");
    const current = app.sidebar.continuation();
    app.sidebar.deferFocus(focus);
    app.palette.previewChanged("a");
    expect(current()).toBe(true);
    frames[0](0);
    expect(focus).toHaveBeenCalledOnce();
    focus.mockClear();
    app.sidebar.deferFocus(focus);
    app.palette.previewChanged("b");
    frames[1](0);
    app.sidebar.deferFocus(focus);
    app.palette.previewChanged(null);
    frames[2](0);
    app.palette.previewChanged("a");
    expect(current()).toBe(false);
    expect(focus).not.toHaveBeenCalled();
    expect(app.push).not.toHaveBeenCalled();
    expect(app.replace).not.toHaveBeenCalled();
    expect(app.view()).toBe(app.original);
  });

  it("invalidates pending work on history, cleanup/setup and an A to B to A return", () => {
    const events = new EventTarget();
    const app = workspace();
    const unmount = app.controller.listenForHistory(events);
    const beforeHistory = app.sidebar.continuation();
    app.sidebar.open("/requests/a");
    events.dispatchEvent(new Event("popstate"));
    expect(beforeHistory()).toBe(false);
    expect(app.sidebar.arrive("a", vi.fn())).toBe(false);
    const beforeCleanup = app.sidebar.continuation();
    unmount();
    const cleanup = app.controller.listenForHistory(events);
    app.palette.open("/requests/b");
    app.sidebar.open("/requests/a");
    expect(beforeCleanup()).toBe(false);
    const beforeUnmount = app.sidebar.continuation();
    cleanup();
    expect(beforeUnmount()).toBe(false);
    expect(app.sidebar.arrive("a", vi.fn())).toBe(false);
  });

  it("records the current detail return before route restoration removes its registration", () => {
    const events = new EventTarget(),
      app = workspace();
    const cleanup = app.controller.listenForHistory(events);
    const order: string[] = [];
    const stale = app.sidebar.continuation();
    const stopRemembering = app.sidebar.onHistoryReturn(() => order.push("remember row"));
    events.addEventListener("popstate", () => {
      order.push("restore route");
      stopRemembering();
      expect(stale()).toBe(false);
    });
    events.dispatchEvent(new Event("popstate"));
    expect(order).toEqual(["remember row", "restore route"]);
    order.length = 0;
    events.dispatchEvent(new Event("popstate"));
    expect(order).toEqual(["restore route"]);
    cleanup();
  });

  it("keeps only the latest detail's history return and clears it with the workspace", () => {
    const events = new EventTarget(),
      app = workspace();
    const cleanup = app.controller.listenForHistory(events);
    const old = vi.fn(),
      current = vi.fn();
    const stopOld = app.sidebar.onHistoryReturn(old);
    app.palette.onHistoryReturn(current);
    stopOld();
    events.dispatchEvent(new Event("popstate"));
    expect(old).not.toHaveBeenCalled();
    expect(current).toHaveBeenCalledOnce();
    cleanup();
    const unmount = app.controller.listenForHistory(events);
    events.dispatchEvent(new Event("popstate"));
    expect(current).toHaveBeenCalledOnce();
    unmount();
  });
});

it("opens a saved view through navigation and clears its association on an ordinary Project choice", () => {
  const app = workspace("/requests/a");
  const current = app.sidebar.continuation();
  app.sidebar.selectList({ status: "done", project: "named", savedView: "personal-view" });
  expect(current()).toBe(false);
  expect(app.view()).toMatchObject({ status: "done", project: "named", savedView: "personal-view" });
  expect(app.view().shownCounts).toEqual({});
  expect(app.view().localFilters).toBe(app.original.localFilters);
  expect(app.push).toHaveBeenCalledExactlyOnceWith(`/?status=done&project=named&${DISPLAY}`);
  app.palette.selectList({ project: "named" });
  expect(app.view().savedView).toBeUndefined();
});
