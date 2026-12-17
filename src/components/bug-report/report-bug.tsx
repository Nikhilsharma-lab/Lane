"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { couldNotOpen, popupCode, usePopupCode } from "@/components/popup/lazy-popup";

/**
 * #637 (spec #631, #599): Lane's one way into a Bug report. The frame mounts this only while Bug reports are on
 * (`bugReports()`, read by the server frame), so with the switch off there is no row and nothing to open. The sidebar's
 * foot row (and, with #639, the Announcement bar's action) calls `useReportBug()`'s opener. The popup's code loads on
 * the first open, through `popupCode`, and stays rendered, closed, between opens.
 */
const reportBugCode = popupCode(() => import("./report-bug-popup"));

export type BugReportFrame = { orgId: string; workspaceName: string; fullName: string; email: string; build: string };

const ReportBugContext = createContext<(() => void) | null>(null);

/** Opens the Report a bug popup; null while Bug reports are off, so callers show nothing. */
export const useReportBug = () => useContext(ReportBugContext);

export function ReportBugProvider({ frame, children }: { frame: BugReportFrame; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  // The control that opened it, for focus to return to when the click didn't focus it (Safari) or the code was late.
  const opener = useRef<HTMLElement | null>(null);
  const popup = usePopupCode(reportBugCode, open, () => couldNotOpen("report-bug", setOpen));
  const show = useCallback(() => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setOpen(true);
  }, []);
  return (
    <ReportBugContext value={show}>
      {children}
      {popup && (
        <popup.ReportBugPopup
          {...frame}
          open={open}
          onOpenChange={setOpen}
          returnFocus={() =>
            opener.current?.isConnected ? opener.current : document.querySelector<HTMLElement>("[data-sidebar-foot]")
          }
        />
      )}
    </ReportBugContext>
  );
}
