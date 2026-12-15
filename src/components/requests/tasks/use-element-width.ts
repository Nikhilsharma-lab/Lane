"use client";

import { useLayoutEffect, useState, type RefObject } from "react";

/**
 * #636: an element's width as the browser lays it out, followed through a ResizeObserver. Null on the server and in
 * the hydrating render; the first measure lands before the browser paints (a layout effect).
 */
export function useElementWidth(ref: RefObject<HTMLElement | null>) {
  const [width, setWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    // A hidden element (workspace search over the list, a page the router keeps after leaving it) measures 0: it keeps
    // its last width, so hiding it changes nothing it lays out or decides.
    const measure = (width: number) => {
      if (width > 0) setWidth(width);
    };
    measure(element.getBoundingClientRect().width);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => measure(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}
