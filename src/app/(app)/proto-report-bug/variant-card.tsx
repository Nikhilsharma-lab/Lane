"use client";
// PROTOTYPE (#599), throwaway. Version 1, Card: a Vercel-style card at the sidebar's foot (title, one line, a
// full-width button, an X that folds it to a row), a centred modal dialog, and the Announcement bar across the whole
// frame, above the sidebar and the page. Not the final UI.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { Dialog, DialogClose, DialogContent } from "@/components/popup/adaptive-dialog";
import { Button } from "@/components/arc/button/button";
import { AnnouncementBar } from "./arc/announcement-bar";
import { ReportFields } from "./report-fields";
import { BugRow, useSlot, useStored, type ProtoProps } from "./shared";
import { BETA_MESSAGE } from "./messages";
import styles from "./proto.module.css";

export function CardVariant(props: ProtoProps) {
  const foot = useSlot("sidebar-foot");
  const top = useSlot("frame-top");
  const [folded, setFolded] = useStored("card-folded");
  const [open, setOpen] = useState(false);
  const [round, setRound] = useState(0);

  // The bar lies over the frame's top edge, so the frame moves down by its height as it changes (dismissing included).
  useEffect(() => {
    const shell = document.querySelector<HTMLElement>("[data-workspace-shell]");
    if (!top || !shell) return;
    const follow = new ResizeObserver(() => {
      shell.style.paddingTop = `calc(var(--space-2) + ${top.offsetHeight}px)`;
    });
    follow.observe(top);
    return () => {
      follow.disconnect();
      shell.style.paddingTop = "";
    };
  }, [top]);

  const openReport = () => {
    setRound((value) => value + 1);
    setOpen(true);
  };

  return (
    <>
      {top &&
        createPortal(
          <AnnouncementBar id="proto-599-card" tone="inverted" messages={[{ id: "beta", message: BETA_MESSAGE }]} />,
          top,
        )}
      {foot &&
        createPortal(
          folded ? (
            <BugRow onOpen={openReport} />
          ) : (
            <section className={styles.card} aria-labelledby="proto-599-card-title">
              <h2 id="proto-599-card-title" className={styles.cardTitle}>
                Found a bug?
              </h2>
              <p className={styles.cardBody}>Tell the Lane team what broke. A screenshot helps.</p>
              <Button
                size="sm"
                variant="secondary"
                className={styles.fullButton}
                onClick={openReport}
                aria-haspopup="dialog"
              >
                Report a bug
              </Button>
              <button
                type="button"
                className={styles.cardClose}
                aria-label="Fold into a row"
                onClick={() => {
                  setFolded(true);
                  requestAnimationFrame(() =>
                    document.querySelector<HTMLElement>('[data-proto-slot="sidebar-foot"] button')?.focus(),
                  );
                }}
              >
                <X strokeWidth={1.75} aria-hidden="true" />
              </button>
            </section>
          ),
          foot,
        )}
      {/* Lane's one popup (#263): Arc's dialog from 640px, Arc's bottom sheet under it, and "Discard what you
      typed?" before a stray close drops the note. */}
      <Dialog open={open} onOpenChange={setOpen} guardTypedText>
        <DialogContent
          title="Report a bug"
          description="It goes to the Lane team, not to your workspace."
          returnFocus={() => document.querySelector<HTMLElement>('[data-proto-slot="sidebar-foot"] button')}
        >
          <ReportFields
            key={round}
            {...props}
            onDone={() => setOpen(false)}
            cancel={
              <DialogClose asChild>
                <Button variant="ghost">Cancel</Button>
              </DialogClose>
            }
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
