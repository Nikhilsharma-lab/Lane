"use client";

import type { ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Skeleton } from "@/components/arc/skeleton/skeleton";
import { Tooltip } from "@/components/arc/tooltip/tooltip";
import { Placeholder } from "@/components/loading/placeholder";
import { KeyCap } from "@/components/keyboard/key-caps";
import { PageStrip, PageStripProvider } from "@/components/shell/page-strip";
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
 * first frame. #271 (A116): its own module, so the pane draws it before the content's code arrives, never a bare Close. */
export function RequestPeekSkeleton({ onClose, leading }: { onClose?: () => void; leading?: ReactNode }) {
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
        <div className={`${detailStyles.body} ${detailStyles.peekBody}`}>
          {/* #635: the preview's one reading column: its title and state line, then the record. */}
          <header className={detailStyles.titleBlock}>
            <div className={styles.skeletonTitle}>
              <Skeleton label="Loading Request preview" lines={1} />
            </div>
            <div aria-hidden="true" className={styles.skeletonStatus}>
              <Skeleton lines={1} />
            </div>
          </header>
          <div aria-hidden="true" className={styles.skeletonBlocks}>
            <Skeleton lines={3} />
            <Skeleton lines={4} />
          </div>
        </div>
      </Placeholder>
    </section>
  );
}
