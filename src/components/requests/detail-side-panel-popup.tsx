"use client";

import { Dialog, DialogContent } from "@/components/popup/adaptive-dialog";
import type { RequestSidePanelData } from "@/lib/data/request-side-panel";
import { DetailSidePanel, SIDE_PANEL_LABEL } from "./detail-side-panel";
import styles from "./detail.module.css";

/**
 * #635: the side panel below the 1080px dock width, in Lane's adaptive popup (#263): centred from 640px, a bottom
 * sheet below. It replaces the Properties drawer. Loaded on the toggle's first press or focus (detail-side-panel.tsx).
 */
export function DetailSidePanelPopup({
  open,
  onOpenChange,
  returnFocus,
  data,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnFocus: () => void;
  data: RequestSidePanelData | null;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Opened from the bar's toggle, not a Radix trigger, so focus is handed back to it explicitly. */}
      <DialogContent
        title={SIDE_PANEL_LABEL}
        sheetClassName={styles.sheet}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocus();
        }}
      >
        <DetailSidePanel data={data} inSheet />
      </DialogContent>
    </Dialog>
  );
}
