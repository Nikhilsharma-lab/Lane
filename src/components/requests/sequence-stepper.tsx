"use client";

import type { ComponentProps, ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Tooltip } from "@/components/arc/tooltip/tooltip";
import { KeyCap } from "@/components/keyboard/key-caps";
import type { SequencePosition } from "./request-sequence";
import styles from "./detail.module.css";

export type SequenceDirection = "previous" | "next";

const STEPS = {
  previous: { label: "Previous Request", key: "K", Icon: ChevronUp },
  next: { label: "Next Request", key: "J", Icon: ChevronDown },
} as const;

type DataAttributes = { [name: `data-${string}`]: string | undefined };

/**
 * #635, #636: the stepper after Inbox triage's ("3 of 36"), shared by the Request page's bar (DetailSequence) and the
 * list's preview (PreviewStepper): previous and next, then the count. Each caller brings its own buttons' behaviour.
 */
export function SequenceStepper({
  position,
  children,
  ...data
}: { position: SequencePosition; children: ReactNode } & DataAttributes) {
  const { index, total } = position;
  return (
    <div role="group" aria-label={`Request ${index + 1} of ${total} in the list`} className={styles.sequence} {...data}>
      {children}
      <span aria-hidden="true" className={styles.counter}>
        {index + 1} of {total}
      </span>
    </div>
  );
}

/** One of the stepper's two buttons, with its J or K tip; disabled at that end of the list. */
export function SequenceStepButton({
  direction,
  target,
  onStep,
  ...button
}: {
  direction: SequenceDirection;
  target: string | null;
  onStep: (direction: SequenceDirection) => void;
} & Omit<ComponentProps<typeof Button>, "children" | "onClick">) {
  const { label, key, Icon } = STEPS[direction];
  return (
    <Tooltip
      morph="plain"
      side="bottom"
      content={
        <>
          {label}
          <KeyCap className={styles.kbd}>{key}</KeyCap>
        </>
      }
    >
      <Button
        type="button"
        variant="ghost"
        size="sm"
        morph="plain"
        className={styles.iconButton}
        aria-label={label}
        disabled={!target}
        {...button}
        onClick={() => onStep(direction)}
      >
        <Icon strokeWidth={1.75} aria-hidden="true" />
      </Button>
    </Tooltip>
  );
}
