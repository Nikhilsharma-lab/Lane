"use client";

import type { ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Skeleton } from "@/components/arc/skeleton/skeleton";
import { Tooltip } from "@/components/arc/tooltip/tooltip";
import { Placeholder } from "@/components/loading/placeholder";
import { KeyCap } from "@/components/keyboard/key-caps";
import { PageStrip, PageStripProvider } from "@/components/shell/page-strip";
import { useSidePanelFolded } from "./side-panel-fold";
import { SidePanelSkeleton } from "./side-panel-skeleton";
import { ActivitySkeleton } from "./detail-skeleton";
import detailStyles from "./detail.module.css";
import styles from "./request-peek.module.css";

/** The shell's trail and sidebar control belong to the page's strip, not the preview's. */
const PREVIEW_FRAME = { trail: [], expand: null, link: "a" as const };
export function PreviewFrame({ children }: { children: React.ReactNode }) {
  return <PageStripProvider value={PREVIEW_FRAME}>{children}</PageStripProvider>;
}

export function PreviewClose({ onClose }: { onClose: () => void }) {
  return (
    <Tooltip
      morph="plain"
      side="bottom"
      content={
        <>
          Close preview<KeyCap className={styles.kbd}>Esc</KeyCap>
        </>
      }
    >
      <Button
        type="button"
        variant="ghost"
        size="sm"
        morph="plain"
        className={detailStyles.iconButton}
        aria-label="Close preview"
        onClick={onClose}
        data-request-peek-close=""
      >
        <X strokeWidth={1.75} aria-hidden="true" />
      </Button>
    </Tooltip>
  );
}

/** The bar's start: the list's stepper (#636), else the Inbox's Close. */
export function previewLeading(stepper: ReactNode, onClose?: () => void) {
  return stepper ?? (onClose ? <PreviewClose onClose={onClose} /> : undefined);
}

/** The pane's boxes while its code or its Request loads. Close (the Inbox) or the stepper (the list) is there from the
 * first frame. #271 (A116): its own module, so the pane draws it before the content's code arrives, never a bare Close.
 * #701: where the loaded pane will dock the side panel (`dockPanel`, unless folded), the skeleton keeps the panel's
 * place, so the reading column doesn't narrow when the Request lands. */
export function RequestPeekSkeleton({
  onClose,
  leading,
  dockPanel = false,
}: {
  onClose?: () => void;
  leading?: ReactNode;
  dockPanel?: boolean;
}) {
  const [panelFolded] = useSidePanelFolded();
  return (
    <section className={detailStyles.root} aria-busy="true" data-skeleton="request-preview">
      <PreviewFrame>
        <PageStrip
          leading={previewLeading(leading, onClose)}
          title={
            <span aria-hidden="true" className="block w-16">
              <Skeleton lines={1} />
            </span>
          }
        />
      </PreviewFrame>
      <Placeholder>
        <div className={detailStyles.frame}>
          <div className={`${detailStyles.body} ${detailStyles.peekBody}`}>
            {/* #635: the preview's one reading column: its title and meta line (#719), then the record. */}
            <header className={detailStyles.titleBlock}>
              <div className={styles.skeletonTitle}>
                <Skeleton label="Loading Request preview" lines={1} />
              </div>
              <div aria-hidden="true" className={detailStyles.skeletonMetaLine}>
                <Skeleton lines={1} />
              </div>
            </header>
            <div aria-hidden="true" className={styles.skeletonBlocks}>
              <Skeleton lines={3} />
              <Skeleton lines={4} />
            </div>
            {/* #721 (B27): the stream and the comment box at the column's foot, as the page's skeleton holds them. */}
            <ActivitySkeleton />
          </div>
          {/* The docked panel's box (detail-side-panel.tsx), in its order. */}
          {dockPanel && !panelFolded && (
            <div aria-hidden="true" className={detailStyles.panel}>
              <SidePanelSkeleton />
            </div>
          )}
        </div>
      </Placeholder>
    </section>
  );
}
