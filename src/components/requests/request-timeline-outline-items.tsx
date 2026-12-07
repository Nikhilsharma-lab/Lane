"use client";
import type { ReactNode } from "react";
import { Button } from "@/components/arc/button/button";
import type { OutlineLine, TimelineStep } from "./request-timeline-model";
import { JourneyLine } from "./journey-line";
import styles from "./request-timeline.module.css";
import { Placeholder } from "@/components/loading/placeholder";
import { SectionHeading } from "./section-heading";

const STATE_WORDS: Record<TimelineStep["state"], string> = {
  finished: "finished",
  current: "current step",
  upcoming: "not reached yet",
  skipped: "skipped",
};

/** A line the journey's reads fill in, held one line high (#295), through Lane's one placeholder (#262), whose
 * wrapper adds no box. */
export const Held = () => (
  <Placeholder>
    <p className={styles.held} aria-hidden="true" data-pending="">
      <span />
    </p>
  </Placeholder>
);
export const outlineLine = (line: OutlineLine, index: number) =>
  line === null ? (
    <Held key={index} />
  ) : typeof line === "string" ? (
    <p key={index} className={styles.muted}>
      {line}
    </p>
  ) : (
    <JourneyLine key={index} line={line} />
  );
/** A button the journey's reads will show, held at its size: Arc's own button, unseen, on the skeleton's fill. */
export const HeldButton = ({ label }: { label: string }) => (
  <span className={styles.heldButton}>
    <Button variant="secondary" disabled tabIndex={-1}>
      {label}
    </Button>
  </span>
);

/** One step of the journey. The outline and the read journey both draw steps through here, so each part keeps its
 * place in the tree and the reviewers, drawn in the outline, stay mounted when the reads arrive. */
export function stepItem(
  step: Pick<TimelineStep, "status" | "label" | "state">,
  parts: {
    happened: ReactNode;
    details: ReactNode;
    countdown: ReactNode;
    next: ReactNode;
    actions: ReactNode;
    form: ReactNode;
  },
) {
  return (
    <li
      key={step.status}
      className={styles.step}
      data-state={step.state}
      aria-current={step.state === "current" ? "step" : undefined}
    >
      <span className={styles.marker} aria-hidden="true" />
      <div className={styles.stepBody}>
        <SectionHeading level={3} id={`journey-${step.status}`} className={styles.stepHeading}>
          {step.label}
          <span className="sr-only"> ({STATE_WORDS[step.state]})</span>
        </SectionHeading>
        {step.state === "skipped" && <p className={styles.muted}>Skipped</p>}
        {parts.happened}
        {parts.details}
        {parts.countdown}
        {parts.next}
        {parts.actions}
        {parts.form}
      </div>
    </li>
  );
}
