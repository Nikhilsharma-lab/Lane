"use client";

import type { SequencePosition } from "./request-sequence";
import { SequenceStepButton, SequenceStepper, type SequenceDirection } from "./sequence-stepper";

/**
 * #636: the preview's stepper on the Requests list, after Inbox triage's ("3 of 36"), the page's own stepper
 * (sequence-stepper.tsx): previous and next with their J and K tips, then the count. It steps along the list, and the
 * preview follows the row it lands on. `claimFocus` says whether the button pressed last should take focus again: J
 * and K replace the preview's content, and the stepper with it.
 */
export function PreviewStepper({
  position,
  onStep,
  claimFocus,
}: {
  position: SequencePosition | null;
  onStep: (direction: SequenceDirection) => void;
  claimFocus: (direction: SequenceDirection) => boolean;
}) {
  if (!position) return null;
  return (
    <SequenceStepper position={position} data-preview-stepper="">
      {(["previous", "next"] as const).map((direction) => {
        const target = direction === "next" ? position.nextId : position.previousId;
        return (
          <SequenceStepButton
            key={direction}
            direction={direction}
            target={target}
            onStep={onStep}
            ref={(node: HTMLButtonElement | null) => {
              if (node && target && claimFocus(direction)) node.focus({ preventScroll: true });
            }}
            data-preview-step={direction}
          />
        );
      })}
    </SequenceStepper>
  );
}
