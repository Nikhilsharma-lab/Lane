import { useRef } from "react";
import { Button } from "@/components/arc/button/button";
import { DropdownMenu } from "@/components/arc/dropdown-menu/dropdown-menu";
import type { JourneyAction } from "@/lib/request-journey";
import type { CurrentStep, StepAction } from "./request-timeline-model";
import styles from "./request-activity.module.css";

/** #263: a step's action button, where focus goes back when its form closes: the More button for an action in its menu. */
export const actionButton = (action: JourneyAction) =>
  document.querySelector<HTMLElement>(`#activity [data-journey-action="${action}"]`) ??
  document.querySelector<HTMLElement>("#activity [data-journey-more]");

/**
 * The reader's step actions after the Activity stream (spec #715, #721): only the ones they can take now, each plain
 * (the bar's slot holds the filled copy), and the less common ones behind "More" (#241), Void incorrect release last
 * and set apart. Each opens its form, and Reopen moves the Request back at once. Never a greyed button, never a reason.
 */
export function JourneyStepActions({
  step,
  onOpen,
  onReopen,
}: {
  step: Pick<CurrentStep, "label" | "actions" | "more">;
  onOpen: (action: JourneyAction) => void;
  onReopen: () => void;
}) {
  // An item that opens a form keeps focus there: the menu doesn't take it back to More as it closes.
  const chose = useRef(false);
  const run = (action: StepAction) => (action === "reopen" ? onReopen() : onOpen(action));
  if (!step.actions.length && !step.more.length) return null;
  return (
    <ul className={styles.actions} aria-label={`${step.label} actions`}>
      {step.actions.map((action) => (
        <li key={action.action}>
          <Button variant="secondary" data-journey-action={action.action} onClick={() => run(action.action)}>
            {action.label}
          </Button>
        </li>
      ))}
      {step.more.length > 0 && (
        <li>
          <DropdownMenu
            label="More"
            trigger={
              <Button variant="secondary" data-journey-more="">
                More
              </Button>
            }
            onCloseAutoFocus={(event) => {
              if (chose.current) event.preventDefault();
              chose.current = false;
            }}
            items={step.more.map((action) => ({
              label: action.label,
              separatorBefore: action.separated,
              destructive: action.action === "voidRelease",
              onSelect: () => {
                chose.current = true;
                run(action.action);
              },
            }))}
          />
        </li>
      )}
    </ul>
  );
}
