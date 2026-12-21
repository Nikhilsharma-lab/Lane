/**
 * Plan item 2.4 (A232): which row the Requests list focuses when a person comes back to it. Whatever sends them back
 * (Esc, the back link, the browser's Back) names the Request here; the list reads it once as it shows and focuses
 * that row (request-workspace-keyboard.tsx).
 */

const RETURN_FOCUS_KEY = "lane:request-return-focus";
/** The row a list's history entry opened. Kept beside the router's own fields in `history.state`. */
const OPENED_ROW_KEY = "laneOpenedRow";

export function readReturnFocus() {
  try {
    return window.sessionStorage.getItem(RETURN_FOCUS_KEY);
  } catch {
    return null;
  }
}

export function rememberReturnFocus(id: string) {
  try {
    window.sessionStorage.setItem(RETURN_FOCUS_KEY, id);
  } catch {
    /* Navigation works when storage is disabled. */
  }
}

export function clearReturnFocus() {
  try {
    window.sessionStorage.removeItem(RETURN_FOCUS_KEY);
  } catch {
    /* Storage may be disabled. */
  }
}

/**
 * The list marks its own history entry with the row it opens, as it opens it (2026-12-17). Back before the Request
 * page has loaded comes back to this entry with nothing else to say which row it was: only a loaded page registers
 * its own return (`onHistoryReturn`).
 */
export function markOpenedRow(id: string) {
  try {
    window.history.replaceState({ ...window.history.state, [OPENED_ROW_KEY]: id }, "");
  } catch {
    /* Back then focuses nothing, as before. */
  }
}

/**
 * On Back or Forward: the row the arrived-at list entry opened, if it opened one. The mark is used once, so coming
 * back to the list later from somewhere else, or reloading it, moves focus nowhere.
 */
export function takeOpenedRow(event: Event): string | null {
  const state: unknown = "state" in event ? event.state : null;
  if (!state || typeof state !== "object" || !(OPENED_ROW_KEY in state)) return null;
  const { [OPENED_ROW_KEY]: opened, ...rest } = state as Record<string, unknown>;
  try {
    // The router's own fields stay, so its patched replaceState passes this through untouched.
    if (window.history.state?.[OPENED_ROW_KEY] === opened) window.history.replaceState(rest, "");
  } catch {
    /* The mark stays; the list still focuses the row this once. */
  }
  return typeof opened === "string" ? opened : null;
}
