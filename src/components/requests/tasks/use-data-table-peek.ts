"use client";

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useState,
  type Dispatch,
  type MouseEvent as ReactMouseEvent,
  type RefObject,
  type SetStateAction,
} from "react";
import type { OverviewRequest } from "@/lib/request-overview";
import type { Announce } from "../list-announcer";
import { requestIdOf, type GridKey } from "../request-grid-keys";
import { restoreRequestFocus } from "../list-focus";
import { useRequestNavigation } from "../request-navigation";
import { captureSequence } from "../request-sequence";

export function useDataTablePeek({
  peekId,
  setPeekId,
  peekIdRef,
  peekKeyRef,
  peekAvailable,
  shownPeek,
  openPeek,
  announce,
  gridKeys,
  focusGridKey,
  viewSignature,
  serverRows,
  matching,
}: {
  peekId: string | null;
  setPeekId: Dispatch<SetStateAction<string | null>>;
  peekIdRef: RefObject<string | null>;
  /** #564: the copy of the previewed Request that opened it, or that J and K last moved the preview to. */
  peekKeyRef: RefObject<GridKey | null>;
  peekAvailable: boolean;
  shownPeek: string | null;
  openPeek: (id: string, key: GridKey) => void;
  announce: Announce;
  gridKeys: GridKey[];
  focusGridKey: (key: GridKey) => void;
  viewSignature: string;
  serverRows: OverviewRequest[];
  matching: OverviewRequest[];
}) {
  let nextPeekId = peekId;
  const [peekView, setPeekView] = useState(viewSignature);
  if (peekView !== viewSignature) {
    setPeekView(viewSignature);
    if (nextPeekId && !gridKeys.some((key) => requestIdOf(key) === nextPeekId)) nextPeekId = null;
  }
  // #240 decision 2: a window narrowed below 1280px closes the preview and focus goes back to its row (below);
  // widening it again does not bring one back unasked.
  const [lostPeek, setLostPeek] = useState<{ id: string } | null>(null);
  if (!peekAvailable && nextPeekId) {
    setLostPeek({ id: nextPeekId });
    nextPeekId = null;
  }
  if (nextPeekId !== peekId) setPeekId(nextPeekId);
  // A211 (#275): Preview from the row menu leaves focus on the row itself, as Escape from the menu does.
  const peekFromMenu = useMemo(
    () =>
      peekAvailable
        ? (id: string, key: GridKey) => {
            focusGridKey(key);
            openPeek(id, key);
          }
        : null,
    [peekAvailable, focusGridKey, openPeek],
  );
  const leavePeek = useCallback(
    (id: string) => {
      announce("Preview closed.", { key: "preview" });
      // Back to the copy of the previewed Request it was opened from (#564), else another copy of it, else the row
      // that took its place.
      const from = peekKeyRef.current;
      const key =
        from && requestIdOf(from) === id && gridKeys.includes(from)
          ? from
          : gridKeys.find((item) => requestIdOf(item) === id);
      if (key) focusGridKey(key);
      else restoreRequestFocus(id, { force: true });
    },
    [gridKeys, focusGridKey, announce, peekKeyRef],
  );
  const closePeek = useCallback(() => {
    const id = peekId;
    setPeekId(null);
    if (id) leavePeek(id);
  }, [peekId, leavePeek]);
  const returnFromLostPeek = useEffectEvent((id: string) => {
    // Only focus that was in the preview, or went with it, comes back: a person typing in the toolbar keeps their place.
    const focused = document.activeElement;
    if (!focused || focused === document.body || focused.closest("[data-request-peek]")) leavePeek(id);
  });
  useEffect(() => {
    if (lostPeek) returnFromLostPeek(lostPeek.id);
  }, [lostPeek]);
  const peekRow = useMemo(
    () => (shownPeek ? (serverRows.find((row) => row.id === shownPeek) ?? null) : null),
    [serverRows, shownPeek],
  );
  // Plan item 2.5: opening a Request from the list records the order it shows,
  // shown or not, so detail can offer previous and next. The row menu's
  // "Open Request" and Enter both click the title link, so one capture covers all three.
  const navigation = useRequestNavigation();
  // All preview paths converge here: pointer/menu, active row, close, filters and
  // breakpoint changes. Invalidate before paint, not after Arc's exit unmount.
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
      // Enter and Open Request still follow the real link; modifiers retain native new-tab behavior.
      if (peekAvailable && event.detail > 0) {
        event.preventDefault();
        // #564: the preview is the Request's. A click on the copy it was opened from closes it; on another copy of
        // it, the preview stays as it is and focus moves there.
        if (peekIdRef.current === openedId && peekKeyRef.current === openedKey) closePeek();
        else {
          focusGridKey(openedKey);
          openPeek(openedId, openedKey);
        }
        return;
      }
      if (!link) {
        row?.querySelector<HTMLAnchorElement>("a[data-request-title]")?.click();
        return;
      }
      navigation.prepareDetail(openedId, {
        sequence: captureSequence(
          matching.map((row) => row.id),
          openedId,
        ),
      });
    },
    [matching, navigation, peekAvailable, focusGridKey, openPeek, closePeek, peekKeyRef, peekIdRef],
  );
  return { peekFromMenu, closePeek, peekRow, navigation, captureOpen };
}
