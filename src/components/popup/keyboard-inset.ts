"use client";

import { useEffect } from "react";

/**
 * #527 (#505): how much of the page a phone's on-screen keyboard covers, read from the browser's visual viewport. Lane
 * sets no `interactive-widget`, so on iOS and Android the keyboard covers the page instead of shrinking it, and only the
 * visual viewport gets shorter. While `on`, the page's root carries the cover as `--keyboard-inset` and, while there is
 * one, `data-keyboard`; a fixed phone sheet (phone-sheet.tsx) ends its content there. When the cover changes, the field
 * being typed in is brought back into sight.
 */
export function useKeyboardInset(on: boolean) {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!on || !viewport) return;
    const root = document.documentElement;
    let covered = 0;
    let frame = 0;
    const update = () => {
      const next = Math.max(0, Math.round(root.clientHeight - viewport.height - viewport.offsetTop));
      if (next === covered) return;
      covered = next;
      root.style.setProperty("--keyboard-inset", `${next}px`);
      root.toggleAttribute("data-keyboard", next > 0);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => document.activeElement?.scrollIntoView({ block: "nearest" }));
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      cancelAnimationFrame(frame);
      root.style.removeProperty("--keyboard-inset");
      root.removeAttribute("data-keyboard");
    };
  }, [on]);
}
