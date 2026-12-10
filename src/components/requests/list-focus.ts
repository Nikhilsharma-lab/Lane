/**
 * Plan item 2.4: where focus goes back to on the Requests list. The row is the
 * list's one tab stop, so every restoration targets the row, not its title link.
 */

import { isShown } from "@/lib/keyboard-guards";

export { isShown, overlayOpen } from "@/lib/keyboard-guards";

export const requestRowSelector = (id: string) => `[role="row"][data-request-id="${CSS.escape(id)}"]`;

/**
 * #564: a Request may show in more than one row (its own, and nested under its Original Request). A return to the
 * Request lands on its own copy (`data-request-home`) when that shows, else on the first copy that does. A row key
 * ("r:…") names one copy.
 */
export function shownRowOf(target: string): HTMLElement | null {
  if (target.startsWith("r:")) {
    const row = document.querySelector<HTMLElement>(`[role="row"][data-grid-row="${CSS.escape(target)}"]`);
    return isShown(row) ? row : null;
  }
  const rows = [...document.querySelectorAll<HTMLElement>(requestRowSelector(target))].filter(isShown);
  return rows.find((row) => "requestHome" in row.dataset) ?? rows[0] ?? null;
}
const WORKSPACE = '[data-slot="requests-workspace"]';
const TAB_STOP = '[role="row"][tabindex="0"]';
// A214: the list toolbar's title filter (data-table-toolbar.tsx), named apart from workspace search.
const TITLE_FILTER = "button[data-title-filter]";
// Arc ToastStack's region: the only live section that lists additions (Undo, Show it).
const TOAST_STACK = "section[aria-live][aria-relevant]";

/** Focus may be moved for the person only when it is nowhere they chose: the page, the list, or a toast. */
export function mayRestoreFocus() {
  const active = document.activeElement;
  return (
    !active ||
    active === document.body ||
    active === document.documentElement ||
    Boolean(active.closest(`${WORKSPACE}, ${TOAST_STACK}`))
  );
}

/** `visible`: the row shows the keyboard ring even after pointer use (#565: where a new follow-up landed). */
function focus(element: HTMLElement, visible = false) {
  element.focus(visible ? ({ preventScroll: true, focusVisible: true } as FocusOptions) : { preventScroll: true });
  element.scrollIntoView({ block: "nearest" });
  return document.activeElement === element;
}

export type RestoredTo = "row" | "nearby" | "tab-stop" | "filter" | "none";

/**
 * Focuses the Request's row when it is shown (its own copy first, #564). Otherwise the row now at
 * `index` among the grid's rows (the one that took its place), then the
 * grid's tab stop, then the title filter. Does nothing while focus is
 * somewhere the person put it.
 */
export function restoreRequestFocus(
  id: string,
  { index = -1, force = false }: { index?: number; force?: boolean } = {},
): RestoredTo {
  if (!force && !mayRestoreFocus()) return "none";
  const row = shownRowOf(id);
  if (row && focus(row)) return "row";
  const workspace = document.querySelector(WORKSPACE) ?? document;
  if (index >= 0) {
    const rows = [...workspace.querySelectorAll("[data-grid-row]")].filter(isShown);
    const nearby = rows[Math.min(index, rows.length - 1)];
    if (nearby && focus(nearby)) return "nearby";
  }
  const tabStop = workspace.querySelector(TAB_STOP);
  if (isShown(tabStop) && focus(tabStop)) return "tab-stop";
  const filter = workspace.querySelector(TITLE_FILTER);
  if (isShown(filter) && focus(filter)) return "filter";
  return "none";
}

/** The index of this Request's row among the grid's shown rows, read before a move regroups it. */
export function rowIndexOf(id: string) {
  const row = shownRowOf(id);
  const grid = row?.closest('[role="grid"], [role="treegrid"]');
  if (!row || !grid) return -1;
  return [...grid.querySelectorAll("[data-grid-row]")].filter(isShown).indexOf(row);
}

/**
 * Focuses the Request's row as soon as it is shown. Bringing it into view may
 * first expand its group or change the page, so it tries now and then each
 * frame, for up to 20 frames. `onDone(true)` once the row has focus,
 * `onDone(false)` after giving up. Returns a cancel for an effect's cleanup.
 * The list's "Show it" reveal and the return from Request detail both use it.
 * #564: `target` is a Request id (its own copy first) or a row key (that one copy); `onDone` gets the focused row.
 * #565: `visible` gives the row the keyboard ring even after pointer use.
 */
export function focusRowWhenShown(
  target: string,
  onDone: (focused: boolean, row?: HTMLElement) => void,
  { visible = false } = {},
): () => void {
  let frame = 0;
  let attempts = 0;
  const attempt = () => {
    const row = shownRowOf(target);
    if (row && focus(row, visible)) return onDone(true, row);
    if (++attempts < 20) frame = window.requestAnimationFrame(attempt);
    else onDone(false);
  };
  attempt();
  return () => window.cancelAnimationFrame(frame);
}
