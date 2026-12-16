"use client";

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type RefObject,
} from "react";
import {
  gridCommand,
  groupOfKey,
  headerOf,
  isGroupKey,
  isMoreKey,
  isTypingTarget,
  listCommand,
  nextKey,
  originalKeyOf,
  requestIdOf,
  tabbableKey,
  type GridKey,
  type GridMove,
} from "./request-grid-keys";
import { isShown, overlayOpen } from "./list-focus";

export type RequestGridOptions = {
  /** The grid or treegrid element. */
  gridRef: RefObject<HTMLElement | null>;
  /** The list page around it (toolbar and grid); J, K and F work anywhere in it while it is shown. */
  scopeRef: RefObject<HTMLElement | null>;
  /** The grid's rows in list order: headers, Requests and Show more rows (A212). */
  keys: GridKey[];
  /** The group a Request row belongs to, when grouped. */
  groupOf: (key: GridKey) => string | null;
  isCollapsed: (group: string) => boolean;
  setCollapsed: (group: string, collapsed: boolean) => void;
  /** Toggles a Request's selection (X). */
  toggleSelected: (id: string) => void;
  /** #636: Space on a Request row folds the preview away or brings it back. Returns false where no preview is
   * offered (a narrow list). The preview follows the tab stop itself, so moves need no callback. */
  onFoldPreview?: () => boolean;
  /** #636: ] on a row folds the side panel beside the preview alone. Returns false where no preview shows. */
  onPanel?: () => boolean;
  /** #564: an Original Request row's follow-ups, null when none show under it. → and ← unfold and fold them. */
  followUpsOf?: (key: GridKey) => { folded: boolean } | null;
  setFollowUpsFolded?: (key: GridKey, folded: boolean) => void;
};

/** Plan item 2.12: the open preview beside the list. J and K pressed in it move the list from its active row. */
const PEEK = "[data-request-peek]";

/**
 * Plan item 2.4 (decision 8.24): the Requests list as an APG treegrid (grid
 * when ungrouped) with one roving tab stop. Only the row holding the tab stop
 * has tabIndex 0; a move re-renders two rows and focuses after the commit, so
 * the shared Arc ring (which skips tabindex="-1") always draws.
 */
export function useRequestGrid({
  gridRef,
  scopeRef,
  keys,
  groupOf,
  isCollapsed,
  setCollapsed,
  toggleSelected,
  onFoldPreview,
  onPanel,
  followUpsOf,
  setFollowUpsFolded,
}: RequestGridOptions) {
  // #636: `control`: the tab stop came with focus on a control inside the row (its checkbox, a pill), not the row.
  const [active, setActiveState] = useState<{ key: GridKey; index: number; control?: boolean } | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const pendingFocus = useRef<GridKey | null>(null);
  const latestKeys = useRef(keys);
  useLayoutEffect(() => {
    latestKeys.current = keys;
  });
  const tabbable = tabbableKey(keys, active);

  /** Moves the tab stop without moving focus (a click, a restored view). */
  const setActive = useCallback((key: GridKey, index?: number, control = false) => {
    setActiveState((current) =>
      current?.key === key && Boolean(current.control) === control
        ? current
        : { key, index: index ?? Math.max(0, latestKeys.current.indexOf(key)), control },
    );
  }, []);

  /** Moves the tab stop and focuses that row once it has committed as the tab stop. */
  const focusKey = useCallback(
    (key: GridKey, index?: number) => {
      setActive(key, index);
      pendingFocus.current = key;
      setFocusTick((tick) => tick + 1);
    },
    [setActive],
  );

  useLayoutEffect(() => {
    const key = pendingFocus.current;
    if (!key) return;
    // One try, in the commit that made the row the tab stop: a request never waits to steal focus later.
    pendingFocus.current = null;
    const element = gridRef.current?.querySelector(`[data-grid-row="${CSS.escape(key)}"]`);
    if (!isShown(element)) return;
    element.focus({ preventScroll: true });
    // Instant, never smooth: a held J must not queue scroll animations.
    element.scrollIntoView({ block: "nearest" });
  }, [focusTick, keys, gridRef]);

  /** Collapsing the group that holds the tab stop or focus gives both to its header, as in APG. */
  const toggleGroup = useCallback(
    (group: string, collapse: boolean) => {
      const header = `g:${group}`;
      // Focus is read from the page, so a focus that has not re-rendered yet still counts.
      const focusedElement =
        document.activeElement instanceof Element && gridRef.current?.contains(document.activeElement)
          ? document.activeElement
          : null;
      const focusedRow = focusedElement?.closest<HTMLElement>("[data-grid-row]")?.dataset.gridRow;
      const current = focusedRow ?? active?.key;
      if (collapse && current && current !== header && groupOf(current) === group) {
        if (focusedRow) focusKey(header);
        else setActive(header);
      }
      setCollapsed(group, collapse);
    },
    [active?.key, focusKey, gridRef, groupOf, setActive, setCollapsed],
  );

  const openFilter = useCallback(() => {
    const trigger = scopeRef.current?.querySelector<HTMLElement>(
      '[data-slot="requests-toolbar"] [data-filter-trigger]',
    );
    if (!isShown(trigger)) return false;
    trigger.click();
    return true;
  }, [scopeRef]);

  /** Moves from a row as ↓, ↑, J, K, Home or End do. The list has no pages, so its ends stay put. False when nothing moves. */
  const move = (key: GridKey, command: GridMove) => {
    const target = nextKey(keys, key, command);
    if (!target) return false;
    focusRow(target.key);
    return true;
  };
  /** Focuses a row by key; the preview follows the tab stop (#636). */
  const focusRow = (key: GridKey) => {
    focusKey(key);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const grid = gridRef.current,
      target = event.target;
    // Portalled menus and popovers bubble their keys through React; only the grid's own DOM counts.
    if (!grid || !(target instanceof Element) || !grid.contains(target)) return;
    const row = target.closest<HTMLElement>("[data-grid-row]");
    const key = row?.dataset.gridRow;
    if (!row || !key || !grid.contains(row)) return;
    // A held Space repeats nothing, and must not scroll the list under the preview either.
    if (event.key === " " && event.repeat && target === row && onFoldPreview) {
      event.preventDefault();
      return;
    }
    const command = gridCommand(event, isTypingTarget(target));
    if (!command || overlayOpen()) return;
    const group = isGroupKey(key) ? groupOfKey(key) : null;
    switch (command) {
      case "next":
      case "previous":
      case "next-request":
      case "previous-request":
      case "first":
      case "last": {
        if (!move(key, command)) return;
        break;
      }
      case "expand": {
        const first = keys[keys.indexOf(key) + 1];
        if (group) {
          if (isCollapsed(group)) toggleGroup(group, false);
          else if (first && !isGroupKey(first)) focusRow(first);
          break;
        }
        // #564: on an Original Request, → shows its follow-ups, then steps to the first of them.
        const followUps = followUpsOf?.(key);
        if (!followUps) return;
        if (followUps.folded) setFollowUpsFolded?.(key, false);
        else if (first && originalKeyOf(first) === key) focusRow(first);
        break;
      }
      case "collapse": {
        if (group) {
          if (!isCollapsed(group)) toggleGroup(group, true);
          break;
        }
        // #564: ← folds an Original Request's follow-ups, then steps out to the row it is nested under.
        const followUps = followUpsOf?.(key);
        if (followUps && !followUps.folded) {
          setFollowUpsFolded?.(key, true);
          break;
        }
        const original = originalKeyOf(key);
        if (original && keys.includes(original)) {
          focusRow(original);
          break;
        }
        const header = headerOf(keys, key);
        if (!header) return;
        focusKey(header);
        break;
      }
      case "activate": {
        // Enter on a control inside the row is that control's own (a copy button, a link).
        if (target !== row) return;
        if (group) toggleGroup(group, !isCollapsed(group));
        else if (isMoreKey(key)) row.querySelector<HTMLButtonElement>("button")?.click();
        else row.querySelector<HTMLAnchorElement>("a[data-request-title]")?.click();
        break;
      }
      case "select": {
        const id = requestIdOf(key);
        if (!id) return;
        toggleSelected(id);
        break;
      }
      case "filter": {
        if (!openFilter()) return;
        break;
      }
      case "panel": {
        // #636: ] folds the side panel beside the preview, or opens it in the popup; false where no preview shows.
        if (!onPanel?.()) return;
        break;
      }
      case "fold-preview": {
        // Space on a Show more row shows more, as on a button.
        if (target === row && isMoreKey(key)) {
          row.querySelector<HTMLButtonElement>("button")?.click();
          break;
        }
        // Space on a control inside the row is that control’s own; on a Request row it folds the preview (a header has none).
        const id = requestIdOf(key);
        if (target !== row || !id || !onFoldPreview?.()) return;
        break;
      }
    }
    event.preventDefault();
  };

  const onFocus = (event: FocusEvent<HTMLElement>) => {
    const grid = gridRef.current,
      target = event.target;
    if (!grid || !(target instanceof Element) || !grid.contains(target)) return;
    const row = target.closest<HTMLElement>("[data-grid-row]");
    const key = row?.dataset.gridRow;
    if (key && grid.contains(row)) setActive(key, undefined, target !== row);
  };

  // J, K and F also work while focus is elsewhere on the list page: J and K
  // come back to the grid's tab stop, F opens Add filter. The grid handles its own keys first.
  const pageKey = useEffectEvent((event: globalThis.KeyboardEvent) => {
    const scope = scopeRef.current,
      target = event.target;
    if (!scope || !isShown(scope)) return;
    if (target instanceof Node && gridRef.current?.contains(target)) return;
    const command = listCommand(event, isTypingTarget(target));
    if (!command || overlayOpen()) return;
    if (command === "filter") {
      if (openFilter()) event.preventDefault();
      return;
    }
    const direction = command === "focus-next" ? "next-request" : "previous-request";
    // In the open preview, J and K carry on through the list, and the preview follows.
    if (target instanceof Element && target.closest(PEEK) && active && keys.includes(active.key)) {
      if (move(active.key, direction)) event.preventDefault();
      return;
    }
    const stop = gridRef.current?.querySelector<HTMLElement>('[role="row"][tabindex="0"]');
    if (!isShown(stop)) return;
    event.preventDefault();
    // J and K land on a Request (#240 decision 5): from a header or Show more tab stop, the nearest one that way.
    const key = stop.dataset.gridRow;
    const request =
      key && !requestIdOf(key)
        ? (
            nextKey(keys, key, direction) ??
            nextKey(keys, key, direction === "next-request" ? "previous-request" : "next-request")
          )?.key
        : undefined;
    if (request) {
      focusKey(request);
      return;
    }
    stop.focus({ preventScroll: true });
    stop.scrollIntoView({ block: "nearest" });
  });
  useEffect(() => {
    const listener = (event: globalThis.KeyboardEvent) => pageKey(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  return {
    tabbable,
    activeKey: active?.key ?? null,
    /** #636: the tab stop came with a click on a control inside its row; the preview stays where it is. */
    activeFromControl: active?.control ?? false,
    setActive,
    focusKey,
    toggleGroup,
    gridProps: { onKeyDown, onFocus },
  };
}
