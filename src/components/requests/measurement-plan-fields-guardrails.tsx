"use client";

import type { Dispatch, ReactNode, RefObject, SetStateAction } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { GUARDRAIL_COMPARISONS } from "@/lib/guardrail-comparison";
import { createMeasurementGuardrail, MAX_MEASUREMENT_GUARDRAILS, pickDefinition } from "@/lib/request-measurement";
import type { MetricChoice } from "@/lib/metric-definition-rules";
import type { EditorPlan, EditorGuardrail } from "@/lib/request-measurement-editor";
import styles from "./measurement-plan-fields.module.css";
import {
  CompactSelect,
  NumberField,
  SectionHeader,
  type Metric,
  type Option,
} from "./measurement-plan-fields-controls";

const boundaries = GUARDRAIL_COMPARISONS;
/** What a guardrail is for, shown once: beside Add guardrail, then under the first guardrail (#592). */
const GUARDRAIL_HINT = "A metric that must not get worse while the main metric moves, such as error rate.";

export function MeasurementPlanFieldsGuardrails({
  value,
  onChange,
  guardrailRows,
  setGuardrailRows,
  focusAfterRemove,
  focusAfterAddRef,
  addRef,
  metricPicker,
  changeGuardrail,
  prefix,
  legacy,
  disabled,
  error,
  unitOptionsOf,
  changeUnit,
}: {
  value: EditorPlan;
  onChange: (value: EditorPlan) => void;
  guardrailRows: { keys: number[]; nextKey: number };
  setGuardrailRows: Dispatch<SetStateAction<{ keys: number[]; nextKey: number }>>;
  focusAfterRemove: RefObject<boolean>;
  focusAfterAddRef: RefObject<string | null>;
  addRef: RefObject<HTMLButtonElement | null>;
  metricPicker: (
    metric: Metric,
    path: string,
    update: (choice: MetricChoice) => void,
    guardrail?: boolean,
  ) => ReactNode;
  changeGuardrail: (index: number, next: Partial<EditorGuardrail>) => void;
  prefix: string;
  legacy: boolean;
  disabled: boolean;
  error: (path: string, edited?: boolean) => string | undefined;
  unitOptionsOf: (metric: Metric) => Option[];
  changeUnit: (metric: Metric, next: Metric["unit"], update: (metric: Metric) => void) => void;
}) {
  return (
    <>
      {value.guardrails.map((guardrail, index) => {
        const path = `guardrails.${index}`;
        return (
          <section key={guardrailRows.keys[index]} className={styles.section} aria-label={`Guardrail ${index + 1}`}>
            <SectionHeader
              title="Guardrail"
              optional
              action={
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={disabled}
                  aria-label={`Remove guardrail ${index + 1}`}
                  onClick={() => {
                    focusAfterRemove.current = true;
                    setGuardrailRows({
                      ...guardrailRows,
                      keys: guardrailRows.keys.filter((_, position) => position !== index),
                    });
                    onChange({ ...value, guardrails: value.guardrails.filter((_, position) => position !== index) });
                  }}
                >
                  Remove
                </Button>
              }
            />
            {index === 0 && <p className={styles.hint}>{GUARDRAIL_HINT}</p>}
            <div className={styles.guardrailControls}>
              {metricPicker(
                guardrail,
                path,
                (choice) => changeGuardrail(index, pickDefinition(createMeasurementGuardrail(), choice)),
                true,
              )}
              {guardrail.key && (
                <div className={styles.thresholdRow}>
                  <CompactSelect
                    id={`${prefix}-${path}-boundary`}
                    label="Comparison"
                    hideLabel
                    value={guardrail.operator}
                    indicatorPosition="left"
                    options={boundaries.map((option) => ({ ...option, trailing: option.symbol }))}
                    disabled={disabled}
                    onChange={(operator) =>
                      changeGuardrail(index, { operator: operator as EditorGuardrail["operator"] })
                    }
                  />
                  <NumberField
                    hideLabel
                    unrestricted={legacy}
                    id={`${prefix}-${path}-limit`}
                    label="Value"
                    value={guardrail.limit}
                    metricKey={guardrail.key}
                    unit={guardrail.unit}
                    disabled={disabled}
                    error={error(`${path}.limit`, guardrail.limit !== null)}
                    onChange={(limit) => changeGuardrail(index, { limit })}
                    unitOptions={unitOptionsOf(guardrail)}
                    unitLocked={!legacy}
                    onUnitChange={(unit) =>
                      changeUnit(guardrail, unit, (metric) => changeGuardrail(index, metric as EditorGuardrail))
                    }
                  />
                </div>
              )}
            </div>
          </section>
        );
      })}
      {!value.guardrails.length && <p className={styles.hint}>{GUARDRAIL_HINT}</p>}
      <Button
        ref={addRef}
        type="button"
        variant="ghost"
        size="sm"
        className={styles.addGuardrail}
        disabled={disabled || value.guardrails.length >= MAX_MEASUREMENT_GUARDRAILS}
        onClick={() => {
          focusAfterAddRef.current = `${prefix}-guardrails.${value.guardrails.length}-key`;
          setGuardrailRows({
            keys: [...guardrailRows.keys, guardrailRows.nextKey],
            nextKey: guardrailRows.nextKey + 1,
          });
          onChange({ ...value, guardrails: [...value.guardrails, createMeasurementGuardrail()] });
        }}
      >
        <Plus className={styles.icon} aria-hidden="true" />
        {value.guardrails.length ? "Add another guardrail" : "Add guardrail"}
      </Button>
    </>
  );
}
