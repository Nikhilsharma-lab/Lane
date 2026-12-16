"use client";

import { useCallback, type Dispatch, type RefObject, type SetStateAction } from "react";
import type { Announce } from "../list-announcer";
import { listPanes } from "../list-panes";
import { usePanelDocks } from "../side-panel-dock";
import { usePreviewFolded, useSidePanelFolded } from "../side-panel-fold";
import { useElementWidth } from "./use-element-width";

/**
 * #636 (spec #631, decision #597): the Triage layout's panes. The list, the preview beside it and the side panel
 * beside the preview; list-panes.ts decides which show from the list's width, the window's 1080px dock rule and the
 * two folds. `offered` is false for fixtures without the row presentation, a context or a reader: no preview.
 * Space (`onFoldPreview`) and the toolbar's button fold the preview, the panel with it; ] (`onPanel`) the panel alone.
 */
export function useListPanes({
  layoutRef,
  offered,
  announce,
  setSummaryOpen,
}: {
  layoutRef: RefObject<HTMLElement | null>;
  offered: boolean;
  announce: Announce;
  setSummaryOpen: Dispatch<SetStateAction<boolean>>;
}) {
  const [previewFolded, setPreviewFolded] = usePreviewFolded();
  const [panelFolded, setSidePanelFolded] = useSidePanelFolded();
  const windowDocks = usePanelDocks();
  const width = useElementWidth(layoutRef);
  const panes = listPanes({ width, windowDocks, previewFolded, panelFolded });
  const beside = offered && panes.beside;
  const previewOffered = offered && panes.preview;
  const foldPreview = useCallback(() => {
    const fold = !previewFolded;
    setPreviewFolded(fold);
    // Unfolded, the preview takes its place back from the summary.
    if (!fold) setSummaryOpen(false);
    announce(fold ? "Preview hidden." : "Preview shown.", { key: "preview" });
  }, [announce, previewFolded, setPreviewFolded, setSummaryOpen]);
  // Stable, so the row menu's Preview (a context every row reads) changes only with the list's width.
  const unfoldPreview = useCallback(() => setPreviewFolded(false), [setPreviewFolded]);
  /** Space on a row. A list too narrow for the preview has nothing to fold. */
  const onFoldPreview = () => {
    if (!beside) return false;
    foldPreview();
    return true;
  };
  /** ] on a row. Docked or folded, the fold flips here, even while the preview's content is still on its way; where
   * the panel can't dock, the preview's toggle opens the popup (detail-side-panel.tsx), once it is there. */
  const onPanel = () => {
    if (!previewOffered) return false;
    if (panes.panel !== "popup") setSidePanelFolded(!panelFolded);
    else layoutRef.current?.querySelector<HTMLButtonElement>("[data-request-peek] [data-detail-panel-toggle]")?.click();
    return true;
  };
  return {
    panes,
    beside,
    previewOffered,
    rowLayout: offered ? panes.rows : ("line" as const),
    previewFolded,
    unfoldPreview,
    foldPreview,
    onFoldPreview,
    onPanel,
  };
}
