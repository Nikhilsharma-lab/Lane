"use client";

import type { ReactNode } from "react";
import { ArrowRight, ListChecks } from "lucide-react";
import { Checkbox } from "@/components/arc/checkbox/checkbox";
import { Input } from "@/components/arc/input/input";
import { Textarea } from "@/components/arc/textarea/textarea";
import { IMPACT_RESULT_MAX } from "@/lib/request-impact";
import type { RequestType } from "@/lib/request-constants";
import { createMeasurementPrimary, pickDefinition } from "@/lib/request-measurement";
import type { MetricChoice } from "@/lib/metric-definition-rules";
import type { EditorPlan, EditorPrimary } from "@/lib/request-measurement-editor";
import styles from "./measurement-plan-fields.module.css";
import { FieldError } from "@/components/forms/field-error";
import { PASS_FAIL_EXAMPLES, PASS_FAIL_RESULT_MAX, PASS_FAIL_DETAIL_MAX, passFailDetails } from "@/lib/pass-fail-check";
import {
  CompactSelect,
  NumberField,
  SectionHeader,
  type Metric,
  type Option,
} from "./measurement-plan-fields-controls";

const checkOptions = Object.entries(PASS_FAIL_EXAMPLES).map(([value, check]) => ({ value, label: check.result }));

export function MeasurementPlanFieldsPrimary({
  value,
  onChange,
  primary,
  metricPicker,
  setNotice,
  unresolved,
  prefix,
  legacy,
  disabled,
  error,
  changePrimary,
  checkDetails,
  primaryException,
  unitOptionsOf,
  changeUnit,
  requestType,
  typeIssue,
}: {
  value: EditorPlan;
  onChange: (value: EditorPlan) => void;
  primary: EditorPrimary;
  metricPicker: (metric: Metric, path: string, update: (choice: MetricChoice | "check") => void) => ReactNode;
  setNotice: (notice: string) => void;
  unresolved: string[];
  prefix: string;
  legacy: boolean;
  disabled: boolean;
  error: (path: string, edited?: boolean) => string | undefined;
  changePrimary: (next: Partial<EditorPrimary>) => void;
  checkDetails: ReturnType<typeof passFailDetails>;
  primaryException: boolean;
  unitOptionsOf: (metric: Metric) => Option[];
  changeUnit: (metric: Metric, next: Metric["unit"], update: (metric: Metric) => void) => void;
  requestType: RequestType | null;
  typeIssue: string | null;
}) {
  return (
    <section
      className={`${styles.section} ${styles.primarySection}`}
      aria-label={primary.key === "check" ? "Pass/fail result" : "Primary metric"}
    >
      <div className={styles.primaryHeader}>
        <SectionHeader title={primary.key === "check" ? "Pass/fail result" : "Primary metric"} />
        <div className={styles.metricRow}>
          {metricPicker(primary, "primary", (choice) => {
            setNotice("");
            onChange({
              ...value,
              primary:
                choice === "check"
                  ? createMeasurementPrimary("check")
                  : pickDefinition(createMeasurementPrimary(), choice),
            });
          })}
        </div>
      </div>
      {unresolved.length > 0 && (
        <p
          className={styles.hint}
          role="status"
        >{`Pick ${unresolved.map((name) => `“${name}”`).join(", ")} again from the Metrics library. ${unresolved.length === 1 ? "It isn’t" : "They aren’t"} in the library in the unit saved here.`}</p>
      )}
      {primary.key &&
        (primary.key === "check" ? (
          <>
            <p className={styles.hint}>Use this for a result you can confirm with a yes or no, rather than a number.</p>
            <CompactSelect
              id={`${prefix}-check`}
              label="Choose an example or describe your own"
              value={legacy && !primary.check && value.verificationResult !== undefined ? "saved" : primary.check}
              options={
                legacy
                  ? [
                      ...(value.verificationResult !== undefined
                        ? [{ value: "saved", label: "Saved verified result" }]
                        : []),
                      ...checkOptions,
                    ]
                  : [...checkOptions, { value: "custom", label: "Describe another result…" }]
              }
              placeholder="Choose a result to check"
              disabled={disabled}
              error={error("primary.check")}
              onChange={(check) => {
                const next = { ...primary, check: check === "saved" ? "" : (check as EditorPrimary["check"]) };
                if (check === "custom") next.checkDetails = { result: "", steps: "", pass: "" };
                else delete next.checkDetails;
                onChange({
                  ...value,
                  primary: next,
                  ...(legacy && check !== "saved" ? { verificationResult: passFailDetails(next).pass } : {}),
                });
              }}
              icon={<ListChecks className={styles.icon} aria-hidden="true" />}
            />
            {legacy && !primary.check && value.verificationResult !== undefined && (
              <Textarea
                label="Verified result"
                value={value.verificationResult}
                maxLength={IMPACT_RESULT_MAX}
                disabled={disabled}
                onChange={(event) => onChange({ ...value, verificationResult: event.target.value })}
              />
            )}
            {primary.check === "custom" ? (
              <div className={styles.checkDefinition}>
                <Input
                  label="What should work?"
                  description="Example: Download an invoice from an order."
                  value={primary.checkDetails?.result ?? ""}
                  maxLength={PASS_FAIL_RESULT_MAX}
                  disabled={disabled}
                  required
                  error={error("primary.checkDetails.result")}
                  onChange={(event) => changePrimary({ checkDetails: { ...checkDetails, result: event.target.value } })}
                />
                <Textarea
                  className={styles.checkAnswer}
                  rows={2}
                  label="How will you check it?"
                  description="Example: Open an order and choose Download invoice."
                  value={primary.checkDetails?.steps ?? ""}
                  maxLength={PASS_FAIL_DETAIL_MAX}
                  disabled={disabled}
                  required
                  error={error("primary.checkDetails.steps")}
                  onChange={(event) => changePrimary({ checkDetails: { ...checkDetails, steps: event.target.value } })}
                />
                <Textarea
                  className={styles.checkAnswer}
                  rows={2}
                  label="What must happen for it to pass?"
                  description="Example: A PDF opens with the matching order number and amount. Describe something another person can verify."
                  value={primary.checkDetails?.pass ?? ""}
                  maxLength={PASS_FAIL_DETAIL_MAX}
                  disabled={disabled}
                  required
                  error={error("primary.checkDetails.pass")}
                  onChange={(event) => changePrimary({ checkDetails: { ...checkDetails, pass: event.target.value } })}
                />
              </div>
            ) : (
              primary.check && (
                <div className={styles.checkDefinition}>
                  <h3>How to check</h3>
                  <p>{checkDetails.steps}</p>
                  <h3>It passes when</h3>
                  <p>{checkDetails.pass}</p>
                </div>
              )
            )}
          </>
        ) : (
          <>
            <div
              className={styles.valueComparison}
              role="group"
              aria-label="Current value and goal for the primary metric"
            >
              <NumberField
                unrestricted={legacy}
                id={`${prefix}-current`}
                label="Current value"
                value={primary.current}
                metricKey={primary.key}
                unit={primary.unit}
                disabled={disabled}
                noBaseline={primaryException}
                error={error("primary.current", primary.current !== null)}
                onChange={(current) => changePrimary({ current })}
                unitOptions={unitOptionsOf(primary)}
                unitLocked={!legacy}
                onUnitChange={(unit) =>
                  changeUnit(primary, unit, (metric) => onChange({ ...value, primary: metric as EditorPrimary }))
                }
              />
              <ArrowRight className={styles.valueDirection} data-icon-size="md" aria-hidden="true" />
              <NumberField
                unrestricted={legacy}
                id={`${prefix}-target`}
                label="Goal after release (optional)"
                value={primary.target}
                metricKey={primary.key}
                unit={primary.unit}
                disabled={disabled}
                error={error("primary.target", primary.target !== null)}
                onChange={(target) => changePrimary({ target })}
                unitOptions={unitOptionsOf(primary)}
                unitLocked={!legacy}
                onUnitChange={(unit) =>
                  changeUnit(primary, unit, (metric) => onChange({ ...value, primary: metric as EditorPrimary }))
                }
              />
            </div>
            {(requestType === "new_feature" || primary.noBaseline) && primary.key && (
              <Checkbox
                label="No existing data. This is a brand-new feature."
                checked={primary.noBaseline}
                disabled={disabled}
                onCheckedChange={(checked) =>
                  changePrimary({
                    noBaseline: checked === true,
                    current: checked === true ? null : primary.current,
                  })
                }
              />
            )}
            <FieldError>{typeIssue}</FieldError>
          </>
        ))}
    </section>
  );
}
