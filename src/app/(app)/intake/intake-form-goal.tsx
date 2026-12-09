"use client";

import { memo, type ComponentProps } from "react";
import type { FieldErrors } from "react-hook-form";
import { Alert } from "@/components/arc/alert/alert";
import { Textarea } from "@/components/arc/textarea/textarea";
import { RadioCards } from "@/components/arc/radio-cards/radio-cards";
import type { RequestInput } from "@/lib/request-schema";
import { NO_MEASURABLE_IMPACT_REASON_MAX, type ExpectedImpactDraft } from "@/lib/request-impact";
import { MeasurementPlanFields } from "@/components/requests/measurement-plan-fields";
import { FieldError } from "@/components/forms/field-error";
import { GOAL_CARDS, goalCardOf, type GoalCard } from "@/lib/goal-cards";
import { goalNeedsPrd } from "@/lib/request-prd";
import { PrdField } from "@/components/requests/prd-field";

import styles from "./intake-form.module.css";
import type RequestEditor from "./intake-form";
import type { shownFields } from "./intake-form-model";
import { FirstRunHint } from "./intake-form-notices";
import type { IntakeFormPrd } from "./use-intake-form-prd";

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
  chooseGoal,
  isSubmitted,
  changeExpectedImpact,
  errors,
  editing,
  active,
  context,
  onMetricBusyChange,
  prd,
  prdReuse,
}: {
  guided: boolean;
  checking: boolean;
  metricBusy: boolean;
  currentValues: Pick<RequestInput, (typeof shownFields)[number]> & { expectedImpact: ExpectedImpactDraft | null };
  chooseGoal: (card: GoalCard) => void;
  isSubmitted: boolean;
  changeExpectedImpact: (value: ExpectedImpactDraft) => void;
  errors: FieldErrors<RequestInput>;
  editing: ComponentProps<typeof RequestEditor>["editing"];
  active: boolean;
  context: { orgId: string };
  onMetricBusyChange: (value: boolean) => void;
  prd: IntakeFormPrd["prd"];
  prdReuse: IntakeFormPrd["prdReuse"];
}) {
  // #525: sent with no Goal card chosen.
  const goalMissing = !currentValues.expectedImpact && Boolean(errors.expectedImpact);
  return (
    <div className={styles.impact}>
      {guided && (
        <FirstRunHint>
          Choose what this Request aims for: a number to move, a yes-or-no check, or nothing to measure.
        </FirstRunHint>
      )}
      <h2 id="intake-goal-heading" className={styles.impactHeading}>
        Goal
      </h2>
      {/* #285 (C20), #525 (#491): three stacked Arc radio cards, none chosen until the person chooses. */}
      <RadioCards
        id="intake-goal-cards"
        aria-labelledby="intake-goal-heading"
        aria-describedby={goalMissing ? "intake-goal-error" : undefined}
        aria-invalid={goalMissing || undefined}
        name="expected-impact-choice"
        layout="list"
        disabled={checking || metricBusy}
        value={goalCardOf(currentValues.expectedImpact)}
        onValueChange={(next) => {
          const card = GOAL_CARDS.find(({ value }) => value === next);
          if (card) chooseGoal(card.value);
        }}
        options={GOAL_CARDS}
      />
      <FieldError id="intake-goal-error">{goalMissing ? "Choose a goal" : undefined}</FieldError>
      {goalNeedsPrd(currentValues.expectedImpact) && (
        <PrdField hint error={errors.prdUrl?.message} disabled={checking} {...prd} {...prdReuse} />
      )}
      {!currentValues.expectedImpact ? null : currentValues.expectedImpact.kind === "no_measurable_impact" ? (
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
                Complete the metric or Pass/fail check, and the measurement window, before reviewing.
              </Alert>
            )}
          <PlanFields
            layout="plain"
            // The library is read on each open, not while the closed composer renders ahead of it (#296, #544).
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
