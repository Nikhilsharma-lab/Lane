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
    setWidth(element.getBoundingClientRect().width);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}
