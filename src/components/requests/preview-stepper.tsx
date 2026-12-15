"use client";

import { ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Tooltip } from "@/components/arc/tooltip/tooltip";
import { KeyCap } from "@/components/keyboard/key-caps";
import type { SequencePosition } from "./request-sequence";
import type { SequenceDirection } from "./detail-sequence";
import styles from "./detail.module.css";

/**
 * #636: the preview's stepper on the Requests list, after Inbox triage's ("3 of 36"), as the page's (DetailSequence)
 * draws it: previous and next with their J and K tips, then the count. It steps along the list, and the preview
 * follows the row it lands on. `claimFocus` says whether the button pressed last should take focus again: J and K
 * replace the preview's content, and the stepper with it.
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
  const { index, total } = position;
  return (
    <div
      role="group"
      aria-label={`Request ${index + 1} of ${total} in the list`}
      className={styles.sequence}
      data-preview-stepper=""
    >
      {(["previous", "next"] as const).map((direction) => {
        const label = direction === "next" ? "Next Request" : "Previous Request";
        const Icon = direction === "next" ? ChevronDown : ChevronUp;
        const target = direction === "next" ? position.nextId : position.previousId;
        return (
          <Tooltip
            key={direction}
            morph="plain"
            side="bottom"
            content={
              <>
                {label}
                <KeyCap className={styles.kbd}>{direction === "next" ? "J" : "K"}</KeyCap>
              </>
            }
          >
            <Button
              ref={(node) => {
                if (node && target && claimFocus(direction)) node.focus({ preventScroll: true });
              }}
              type="button"
              variant="ghost"
              size="sm"
              morph="plain"
              className={styles.iconButton}
              aria-label={label}
              disabled={!target}
              data-preview-step={direction}
              onClick={() => onStep(direction)}
            >
              <Icon strokeWidth={1.75} aria-hidden="true" />
            </Button>
          </Tooltip>
        );
      })}
      <span aria-hidden="true" className={styles.counter}>
        {index + 1} of {total}
      </span>
    </div>
  );
}
