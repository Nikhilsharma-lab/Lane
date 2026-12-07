"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import { Select } from "@/components/arc/select/select";
import type { EditorMetric } from "@/lib/request-measurement-editor";
import styles from "./measurement-plan-fields.module.css";
import { FieldError } from "@/components/forms/field-error";

export type Metric = EditorMetric;
export type Option = { value: string; label: string; disabled?: boolean; icon?: ReactNode; trailing?: ReactNode };

/** Arc owns popup positioning, typeahead, arrow keys, Escape and focus return. */
export function CompactSelect({
  id,
  label,
  value,
  options,
  onChange,
  disabled,
  error,
  icon,
  placeholder = "Choose an option",
  selectedLabel,
  hideLabel = false,
  indicatorPosition,
}: {
  id: string;
  label: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  disabled?: boolean;
  error?: string;
  icon?: ReactNode;
  placeholder?: string;
  selectedLabel?: string;
  hideLabel?: boolean;
  indicatorPosition?: "left" | "right";
}) {
  const shown = selectedLabel ?? options.find((option) => option.value === value)?.label ?? placeholder;
  return (
    <div className={styles.field}>
      {!hideLabel && (
        <div className={styles.labelRow}>
          <span id={`${id}-label`} className={styles.label}>
            {label}
          </span>
        </div>
      )}
      <Select
        indicatorPosition={indicatorPosition}
        id={id}
        label={label}
        value={value}
        options={options}
        disabled={disabled}
        onValueChange={(next) => {
          // Radix's native form bridge can emit an empty change when dependent
          // options mount. Only a real option may replace the controlled value.
          if (options.some((option) => option.value === next && !option.disabled)) onChange(next);
        }}
        onContentKeyDown={(event) => event.stopPropagation()}
        trigger={
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={disabled}
            className={styles.compactButton}
            aria-label={hideLabel ? label : undefined}
            aria-labelledby={hideLabel ? undefined : `${id}-label`}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={`${id}-value${error ? ` ${id}-error` : ""}`}
            title={shown}
          >
            <span className={styles.triggerContent}>
              {icon}
              <span id={`${id}-value`} className={styles.triggerText}>
                {shown}
              </span>
            </span>
          </Button>
        }
      />
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </div>
  );
}

export function NumberField({
  id,
  label,
  value,
  onChange,
  metricKey,
  unit,
  unitOptions,
  onUnitChange,
  unitLabel,
  unitLocked = false,
  disabled,
  noBaseline = false,
  error,
  unrestricted = false,
  hideLabel = false,
}: {
  id: string;
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  metricKey: Metric["key"];
  unit: Metric["unit"];
  unitOptions?: Option[];
  onUnitChange?: (unit: Metric["unit"]) => void;
  unitLabel?: string;
  /** The unit is the Metric definition's (#198): shown, not chosen. */
  unitLocked?: boolean;
  disabled?: boolean;
  noBaseline?: boolean;
  error?: string;
  unrestricted?: boolean;
  hideLabel?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [initialValue] = useState(() => (value === null ? "" : String(value)));
  const syncedRevision = useRef(0);
  const [entry, setEntry] = useState({ value, unit, metricKey, noBaseline, invalid: false, revision: 0 });
  if (
    entry.value !== value ||
    entry.unit !== unit ||
    entry.metricKey !== metricKey ||
    entry.noBaseline !== noBaseline
  ) {
    setEntry({ value, unit, metricKey, noBaseline, invalid: false, revision: entry.revision + 1 });
  }
  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    // Preserve the browser's intermediate numeric text (such as 1e) while
    // typing. Only external model/unit changes replace the visible entry.
    if (syncedRevision.current !== entry.revision) {
      input.value = entry.noBaseline || entry.value === null ? "" : String(entry.value);
      syncedRevision.current = entry.revision;
    }
    input.setCustomValidity(entry.invalid ? "Enter a valid number." : "");
  }, [entry]);
  const message = entry.invalid ? "Enter a valid number." : error;
  return (
    <div className={styles.field}>
      <div className={hideLabel ? styles.srOnly : styles.labelRow}>
        <label id={`${id}-label`} htmlFor={id} className={styles.label}>
          {label}
        </label>
      </div>
      <div className={styles.valueControl}>
        <Input
          ref={inputRef}
          id={id}
          label={label}
          hideLabel
          className={styles.numericInput}
          type="number"
          inputMode={unit === "count" ? "numeric" : "decimal"}
          min={unrestricted ? undefined : 0}
          max={!unrestricted && unit === "percent" ? 100 : undefined}
          step={!unrestricted && unit === "count" ? 1 : "any"}
          disabled={disabled || !unit || noBaseline}
          placeholder={
            noBaseline ? "No existing data" : unit ? (hideLabel ? "Value" : "Enter value") : "Choose a metric and unit"
          }
          defaultValue={initialValue}
          aria-labelledby={`${id}-label`}
          error={message}
          onInput={(event) => {
            // Invalid numeric text and a cleared field both expose value="".
            // onInput also catches that validity-only edit; onChange skips it.
            const input = event.currentTarget;
            const invalid = input.validity.badInput;
            const next = Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : null;
            input.setCustomValidity(invalid ? "Enter a valid number." : "");
            setEntry({ ...entry, value: next, invalid });
            onChange(next);
          }}
        />
        <div className={styles.unitControl}>
          <CompactSelect
            id={`${id}-unit`}
            label={unitLabel ?? `${label} unit`}
            hideLabel
            value={unit}
            options={unitOptions ?? []}
            selectedLabel={
              unit === "percent"
                ? "%"
                : unit === "seconds"
                  ? "sec"
                  : unit === "minutes"
                    ? "min"
                    : unit === "count"
                      ? "Count"
                      : undefined
            }
            placeholder="Unit"
            disabled={disabled || unitLocked || !unitOptions?.length}
            onChange={(next) => onUnitChange?.(next as Metric["unit"])}
          />
        </div>
      </div>
    </div>
  );
}

export function SectionHeader({ title, action, optional }: { title: string; action?: ReactNode; optional?: boolean }) {
  return (
    <header className={styles.sectionHeader}>
      <h2>
        {title}
        {optional && <span className={styles.optional}>Optional</span>}
      </h2>
      {action}
    </header>
  );
}
