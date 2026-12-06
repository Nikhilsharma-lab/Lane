"use client";

import { useEffect, useId, useRef, useState, type ComponentProps } from "react";
import { BottomSheetContent } from "@/components/arc/bottom-sheet/bottom-sheet";
import { navigationStartedAt } from "@/lib/navigation-intent";
import { useKeyboardInset } from "./keyboard-inset";
import { createPopupEntry, type PopupEntryEnvironment } from "./popup-history";
import styles from "./popup.module.css";

export type PhoneSheetProps = ComponentProps<typeof BottomSheetContent> & {
  /**
   * #527: one height whatever it holds, a little shorter than the form's sheet, with its content ending at the top of
   * the on-screen keyboard (keyboard-inset.ts). As in the composer layout, the content fills the body and owns its
   * gutters and scrolling.
   */
  fixed?: boolean;
};

/**
 * #263: the adaptive popup's phone form (adaptive-dialog.tsx), loaded only on a phone. Arc's bottom sheet resting on
 * one detent, under the popup's own Radix root. While it is open the page gains one history entry (popup-history.ts),
 * so the phone's Back closes the panel instead of leaving the page; closing it any other way takes that entry back off.
 * A panel opened over another (the metric popup over the Request form) adds its own entry, so Back closes only it.
 */
export default function PhoneSheet({ open, onDismiss, fixed = false, layout, className, ...props }: PhoneSheetProps) {
  const marker = useId();
  const dismiss = useRef(onDismiss);
  useEffect(() => {
    dismiss.current = onDismiss;
  }, [onDismiss]);
  // One per panel, so a run straight after a release (React's Strict Mode, a remount) keeps the entry it left.
  const [hold] = useState(() => createPopupEntry(marker, browserTab));

  useEffect(() => {
    if (!open) return;
    return hold(() => dismiss.current());
  }, [hold, open]);

  useKeyboardInset(open && fixed);

  return (
    <BottomSheetContent
      {...props}
      open={open}
      onDismiss={onDismiss}
      detents={[0.92]}
      layout={fixed ? "composer" : layout}
      className={fixed ? [className, styles.fixed].filter(Boolean).join(" ") : className}
    />
  );
}

const browserTab: PopupEntryEnvironment = {
  history: {
    get state() {
      return window.history.state;
    },
    pushState: (state, unused) => window.history.pushState(state, unused),
    replaceState: (state, unused) => window.history.replaceState(state, unused),
    back: () => window.history.back(),
  },
  onPopState(listener) {
    window.addEventListener("popstate", listener);
    return () => window.removeEventListener("popstate", listener);
  },
  onLeave(listener) {
    window.addEventListener("beforeunload", listener);
    return () => window.removeEventListener("beforeunload", listener);
  },
  defer: (task) => {
    window.setTimeout(task, 0);
  },
  navigationStartedAt,
  now: () => performance.now(),
  address: () => window.location.href,
};
