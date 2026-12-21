"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from "react";
import type { OverviewRequest } from "@/lib/request-overview";
import { requestIdOf, type GridKey } from "../request-grid-keys";
import { restoreRequestFocus } from "../list-focus";
import { isSameTabRequestLink, useRequestNavigation } from "../request-navigation";
import { captureSequence } from "../request-sequence";
import { markOpenedRow } from "../list-return-focus";

/**
 * #636 (spec #631): focus drives the preview. The preview shows the Request of the list's focused row (its tab stop),
 * and on arrival the first Request in the list, or the one a return to the list restored. A view change that leaves
 * its Request out of the shown rows moves it to the new first Request; a change made in the preview that moves its
 * Request out of the view does not (that is no view change). Returns the Request the preview shows while `shows`.
 */
export function usePreviewTarget({
  activeKey,
  fromControl,
  gridKeys,
  viewSignature,
  shows,
}: {
  /** The grid's tab stop, null on arrival. */
  activeKey: GridKey | null;
  /** The tab stop came with a click on a control inside its row (its checkbox, a pill): the preview stays. */
  fromControl: boolean;
  gridKeys: GridKey[];
  viewSignature: string;
  /** The preview shows (beside the list, not folded, no summary in its place). */
  shows: boolean;
}) {
  const [pick, setPick] = useState<GridKey | null>(null);
  const active = activeKey && !fromControl ? activeKey : null;
  const [seenActive, setSeenActive] = useState<GridKey | null>(active);
  const [pickView, setPickView] = useState(viewSignature);
  let next = pick;
  // The tab stop moving to a Request (J and K, a click, a restored focus) moves the preview; to a header or Show more, it stays.
  if (seenActive !== active) {
    setSeenActive(active);
    if (active && requestIdOf(active)) next = active;
  }
  if (pickView !== viewSignature) {
    setPickView(viewSignature);
    const id = next ? requestIdOf(next) : null;
    if (id && !gridKeys.some((key) => requestIdOf(key) === id)) next = null;
  }
  if (next !== pick) setPick(next);
  const first = gridKeys.find((key) => requestIdOf(key) !== null) ?? null;
  const key = next ?? first;
  return shows && key ? requestIdOf(key) : null;
}

export function useDataTablePeek({
  shownPeek,
  previewOffered,
  beside,
  unfoldPreview,
  focusGridKey,
  showPreview,
  serverRows,
  matching,
}: {
  /** The Request the preview shows, or null. */
  shownPeek: string | null;
  /** A pointer click previews rather than opens: the preview shows beside the list (not folded). */
  previewOffered: boolean;
  /** The list is wide enough for the preview, folded or not: the row menu offers Preview. */
  beside: boolean;
  unfoldPreview: () => void;
  focusGridKey: (key: GridKey) => void;
  /** A click on a row while the summary has the preview's place gives the place back. */
  showPreview: () => void;
  serverRows: OverviewRequest[];
  matching: OverviewRequest[];
}) {
  // The preview going away (the window narrowed, Space, a filter that empties the list) while focus was in it hands
  // focus to its Request's row. Focus the person put somewhere else stays there.
  const lastShown = useRef(shownPeek);
  useEffect(() => {
    const left = lastShown.current;
    lastShown.current = shownPeek;
    if (!left || shownPeek) return;
    const focused = document.activeElement;
    if (!focused || focused === document.body || focused.closest("[data-request-peek]"))
      restoreRequestFocus(left, { force: true });
  }, [shownPeek]);
  const peekRow = useMemo(
    () => (shownPeek ? (serverRows.find((row) => row.id === shownPeek) ?? null) : null),
    [serverRows, shownPeek],
  );
  // Plan item 2.5: opening a Request from the list records the order it shows,
  // shown or not, so detail can offer previous and next. The row menu's
  // "Open Request" and Enter both click the title link, so one capture covers all three.
  const navigation = useRequestNavigation();
  // All preview paths converge here: focus, the folds, filters and width changes. Invalidate before paint.
  useLayoutEffect(() => {
    navigation.previewChanged(shownPeek);
  }, [navigation, shownPeek]);
  const captureOpen = useCallback(
    (event: ReactMouseEvent<HTMLDivElement>) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const target = event.target instanceof Element ? event.target : null;
      const row = target?.closest<HTMLElement>("[data-request-id]");
      const openedId = row?.dataset.requestId;
      const openedKey = row?.dataset.gridRow;
      if (!openedId || !openedKey) return;
      const link = target?.closest("a[data-request-title]");
      // The whole reading surface toggles detail. Labelled controls keep their own actions.
      if (
        !link &&
        target?.closest(
          "button, a, input, select, textarea, [role='checkbox'], [role='menuitem'], [contenteditable='true']",
        )
      )
        return;
      if (link instanceof HTMLAnchorElement && link.target && link.target !== "_self") return;
      const selectedText = window.getSelection();
      if (selectedText?.toString() && row?.contains(selectedText.anchorNode)) return;
      // #636: beside the preview a click focuses the row and shows its Request; it never navigates. Enter and Open
      // Request still follow the real link (a keyboard click has no detail); modifiers keep native new-tab behaviour.
      if (previewOffered && event.detail > 0) {
        event.preventDefault();
        focusGridKey(openedKey);
        showPreview();
        return;
      }
      if (!link) {
        row?.querySelector<HTMLAnchorElement>("a[data-request-title]")?.click();
        return;
      }
      // Back focuses this row even before the Request page has loaded (list-return-focus.ts).
      markOpenedRow(openedId);
      navigation.prepareDetail(openedId, {
        sequence: captureSequence(
          matching.map((row) => row.id),
          openedId,
        ),
      });
    },
    [matching, navigation, previewOffered, focusGridKey, showPreview],
  );
  // The row menu's Preview: that row's Request in the preview, unfolded and in the summary's place.
  const peekFromMenu = useMemo(
    () =>
      beside
        ? (_id: string, key: GridKey) => {
            focusGridKey(key);
            unfoldPreview();
            showPreview();
          }
        : null,
    [beside, focusGridKey, unfoldPreview, showPreview],
  );
  // Open full page from the preview records the list's order, as Enter on the row does (captureOpen).
  const openPeekFullPage = useCallback(
    (event: ReactMouseEvent<HTMLAnchorElement>) => {
      // A new tab or window leaves this tab's detail session alone, as on the row (captureOpen).
      if (!shownPeek || !isSameTabRequestLink(event)) return;
      markOpenedRow(shownPeek);
      navigation.prepareDetail(shownPeek, {
        sequence: captureSequence(
          matching.map((row) => row.id),
          shownPeek,
        ),
      });
    },
    [matching, shownPeek, navigation],
  );
  return { peekRow, captureOpen, peekFromMenu, openPeekFullPage };
}
