"use client";
// PROTOTYPE (#599), throwaway. Version 3, Bar: the Announcement bar carries the one beta note and its "Report a
// bug" action, at the top of the page pane. The sidebar's foot keeps only the small row, which stays after the bar is
// dismissed. The popup is a drawer from the right, so the page being reported stays in view. Not the final UI.
import { useState } from "react";
import { createPortal } from "react-dom";
// Lane's one popup (#263) has no side drawer; that is part of what this version tests, so choosing it needs an exception.
// eslint-disable-next-line no-restricted-imports
import { Drawer, DrawerContent } from "@/components/arc/drawer/drawer";
import { AnnouncementBar } from "./arc/announcement-bar";
import { ReportFields } from "./report-fields";
import { BugRow, useReturnFocus, useSlot, type ProtoProps } from "./shared";
import { BETA_WITH_REPORT } from "./messages";

export function BarVariant(props: ProtoProps) {
  const foot = useSlot("sidebar-foot");
  const top = useSlot("main-top");
  const [open, setOpen] = useState(false);
  const [round, setRound] = useState(0);
  const focus = useReturnFocus();
  const openReport = () => {
    focus.remember();
    setRound((value) => value + 1);
    setOpen(true);
  };

  return (
    <>
      {top &&
        createPortal(
          <AnnouncementBar
            id="proto-599-bar"
            messages={[
              { id: "beta", message: BETA_WITH_REPORT, action: { label: "Report a bug", onClick: openReport } },
            ]}
          />,
          top,
        )}
      {foot && createPortal(<BugRow onOpen={openReport} badge="Beta" />, foot)}
      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerContent
          side="right"
          title="Report a bug"
          description="It goes to the Lane team, not to your workspace."
          onCloseAutoFocus={focus.onCloseAutoFocus}
        >
          <ReportFields key={round} {...props} footerSticky onDone={() => setOpen(false)} />
        </DrawerContent>
      </Drawer>
    </>
  );
}
