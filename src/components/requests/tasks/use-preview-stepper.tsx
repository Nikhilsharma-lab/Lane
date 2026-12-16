"use client";

import { useCallback, useEffect, useRef, type RefObject } from "react";
import type { Announce } from "../list-announcer";
import type { SequenceDirection } from "../sequence-stepper";
import { previewStep, type ListModel } from "../list-view-model";
import { PreviewStepper } from "../preview-stepper";
import { requestIdOf, type GridKey } from "../request-grid-keys";
import type { PeekLoadAhead } from "../request-peek-load-ahead";
import { PREFETCH_INTENT_MS } from "../use-intent-prefetch";

/**
 * #636: the preview's stepper ("3 of 36"): each Request once, over the rows shown so far, in the list's order. A step
 * moves the list's tab stop, so the preview follows, and the button pressed keeps focus in the bar the next Request
 * brings. The previewed Request's neighbours are read into the preview's memory once it rests, so J and K stay instant.
 */
export function usePreviewStepper({
  model,
  shownPeek,
  gridKeys,
  gridRef,
  setActive,
  announce,
  loadAhead,
}: {
  model: Pick<ListModel, "visibleRows">;
  shownPeek: string | null;
  gridKeys: GridKey[];
  gridRef: RefObject<HTMLElement | null>;
  setActive: (key: GridKey) => void;
  announce: Announce;
  loadAhead: PeekLoadAhead | null;
}) {
  const step = shownPeek ? previewStep(model, shownPeek) : null;
  const nextId = step?.nextId ?? null,
    previousId = step?.previousId ?? null;
  useEffect(() => {
    if (!loadAhead) return;
    const timer = window.setTimeout(() => {
      for (const id of [nextId, previousId]) if (id) loadAhead(id, "pointer");
    }, PREFETCH_INTENT_MS);
    return () => window.clearTimeout(timer);
  }, [loadAhead, nextId, previousId]);
  // The buttons live in the preview's bar, which the next Request replaces: the one pressed takes focus again in the
  // new bar (or its loading state's), until focus goes anywhere else.
  const stepFocus = useRef<SequenceDirection | null>(null);
  useEffect(() => {
    const forget = (event: FocusEvent) => {
      if (!(event.target instanceof Element && event.target.closest("[data-preview-step]"))) stepFocus.current = null;
    };
    document.addEventListener("focusin", forget);
    return () => document.removeEventListener("focusin", forget);
  }, []);
  const claimFocus = useCallback((direction: SequenceDirection) => {
    const focused = document.activeElement;
    return (
      stepFocus.current === direction &&
      (!focused || focused === document.body || Boolean(focused.closest("[data-request-peek]")))
    );
  }, []);
  const onStep = (direction: SequenceDirection) => {
    const target = direction === "next" ? nextId : previousId;
    const key = target ? gridKeys.find((item) => requestIdOf(item) === target) : undefined;
    if (!step || !key) return;
    stepFocus.current = direction;
    setActive(key);
    const title = model.visibleRows.find((row) => row.id === target)?.title;
    if (title) announce(`${title}, ${step.index + (direction === "next" ? 2 : 0)} of ${step.total}.`);
    window.requestAnimationFrame(() =>
      gridRef.current?.querySelector(`[data-grid-row="${CSS.escape(key)}"]`)?.scrollIntoView({ block: "nearest" }),
    );
  };
  return <PreviewStepper position={step} onStep={onStep} claimFocus={claimFocus} />;
}
