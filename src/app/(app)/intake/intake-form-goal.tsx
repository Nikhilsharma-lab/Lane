"use client";

import { memo, type ComponentProps } from "react";
import type { FieldErrors } from "react-hook-form";
import { Alert } from "@/components/arc/alert/alert";
import { Textarea } from "@/components/arc/textarea/textarea";
import { RadioCards } from "@/components/arc/radio-cards/radio-cards";
import type { RequestInput } from "@/lib/request-schema";
import { NO_MEASURABLE_IMPACT_REASON_MAX, type ExpectedImpactDraft } from "@/lib/request-impact";
import { MeasurementPlanFields } from "@/components/requests/measurement-plan-fields";

import styles from "./intake-form.module.css";
import type RequestEditor from "./intake-form";
import { GOAL_CHOICES, type shownFields } from "./intake-form-model";
import { FirstRunHint } from "./intake-form-notices";

// The measurement editor (four Radix selects, a menu, number fields and a date dialog) is the
// largest part of the form. It renders only when its own value, the Request type or the step
// changes, and sits out the renders the rest of the form still does (a loaded Project list, a
// picker, a validation error).
const PlanFields = memo(MeasurementPlanFields);

export function IntakeFormGoal({
  guided,
  checking,
  metricBusy,
  currentValues,
  chooseImpact,
  isSubmitted,
  changeExpectedImpact,
  errors,
  editing,
  active,
  context,
  onMetricBusyChange,
}: {
  guided: boolean;
  checking: boolean;
  metricBusy: boolean;
  currentValues: Pick<RequestInput, (typeof shownFields)[number]> & { expectedImpact: ExpectedImpactDraft };
  chooseImpact: (choice: "measure" | "none") => void;
  isSubmitted: boolean;
  changeExpectedImpact: (value: ExpectedImpactDraft) => void;
  errors: FieldErrors<RequestInput>;
  editing: ComponentProps<typeof RequestEditor>["editing"];
  active: boolean;
  context: { orgId: string };
  onMetricBusyChange: (value: boolean) => void;
}) {
  return (
    <div className={styles.impact}>
      {guided && (
        <FirstRunHint>
          Set the goal: pick the metric from the Metrics library, where it is now and where you want it to go.
        </FirstRunHint>
      )}
      <h2 id="intake-goal-heading" className={styles.impactHeading}>
        Goal
      </h2>
      {/* #285 (C20): Arc radio cards, so the card that isn't chosen still reads as a choice. */}
      <RadioCards
        aria-labelledby="intake-goal-heading"
        name="expected-impact-choice"
        disabled={checking || metricBusy}
        value={currentValues.expectedImpact.kind === "no_measurable_impact" ? "none" : "measure"}
        onValueChange={(next) => {
          if (next === "none" || next === "measure") chooseImpact(next);
        }}
        options={GOAL_CHOICES}
      />
      {currentValues.expectedImpact.kind === "no_measurable_impact" ? (
        <Textarea
          label="Why there is no measurable impact"
          value={currentValues.expectedImpact.reason}
          maxLength={NO_MEASURABLE_IMPACT_REASON_MAX}
          disabled={checking}
          error={
            isSubmitted && !currentValues.expectedImpact.reason.trim()
              ? "Say why this Request has no measurable impact"
              : undefined
          }
          onChange={(event) => changeExpectedImpact({ kind: "no_measurable_impact", reason: event.target.value })}
        />
      ) : (
        <>
          {errors.expectedImpact?.type === "server" && errors.expectedImpact.message && (
            <Alert tone="danger" title="Check measurement">
              {errors.expectedImpact.message}
            </Alert>
          )}
          {!editing &&
            currentValues.expectedImpact.kind !== "measurement" &&
            errors.expectedImpact &&
            errors.expectedImpact.type !== "server" && (
              <Alert tone="danger" title="Check measurement">
                Complete the metric or verified result and measurement window before reviewing.
              </Alert>
            )}
          <PlanFields
            layout="plain"
            // The library is read on the first open, not while the closed composer renders ahead of it (#296).
            orgId={active ? context.orgId : undefined}
            value={currentValues.expectedImpact}
            onChange={changeExpectedImpact}
            requestType={currentValues.requestType ?? null}
            disabled={checking || metricBusy}
            onBusyChange={onMetricBusyChange}
            submitted={isSubmitted}
          />
        </>
      )}
    </div>
  );
}
