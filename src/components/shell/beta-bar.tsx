"use client";

import { useMemo } from "react";
import { AnnouncementBar, type Announcement } from "@/components/arc/announcement-bar/announcement-bar";
import { useReportBug } from "@/components/bug-report/report-bug";
import { BUG_REPORT_COPY } from "@/lib/bug-report-rules";
import styles from "./workspace-shell.module.css";

/** The words Nikhil approved on PR #642 (DESIGN.md, 2026-12-14). Changed with a PR, never an editor. */
export const BETA_BAR_COPY = {
  label: "Beta",
  /** While Bug reports are on, beside the "Report a bug" action. */
  withAction: "Lane is in beta and free while it is. Found something broken?",
  /** While they are off (#606 item 7): the question would have no answer, so the bar keeps only the note. */
  note: "Lane is in beta and free while it is.",
} as const;

/** Dismissal is remembered under Arc's own `arc-announcement:<id>` key. A new id would show the bar again. */
export const BETA_BAR_ID = "lane-beta";

/**
 * #639 (spec #631, #599): Lane's only beta note, Arc's Announcement bar at the top of the page pane, beside the
 * sidebar. Its action opens #637's Report a bug popup and exists only while Bug reports are on (`useReportBug()`).
 */
export function BetaBar() {
  const reportBug = useReportBug();
  const messages = useMemo<Announcement[]>(
    () => [
      reportBug
        ? {
            id: "beta",
            message: BETA_BAR_COPY.withAction,
            action: { label: BUG_REPORT_COPY.row, onClick: reportBug },
          }
        : { id: "beta", message: BETA_BAR_COPY.note },
    ],
    [reportBug],
  );
  return (
    <AnnouncementBar
      id={BETA_BAR_ID}
      tone="neutral"
      dismissible
      label={BETA_BAR_COPY.label}
      messages={messages}
      className={styles.betaBar}
    />
  );
}
