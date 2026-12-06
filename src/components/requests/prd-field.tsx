"use client";
import { FieldError } from "@/components/forms/field-error";
import { PRD_HINT, PRD_LABEL } from "@/lib/request-prd";
import { PrdLink } from "./prd-link";
import { PrdLinkPopover } from "./prd-link-popover";
import styles from "./prd.module.css";

/**
 * The Request form's "PRD or brief" field (#532), under the Goal cards for a Metric or a Pass/fail check, and in the
 * same spot on a Guest's form without the hint. Optional while writing; the value lives outside the goal, so switching
 * to No measurable impact hides the field and keeps what was entered.
 */
export function PrdField({
  value,
  hint,
  error,
  disabled,
  onChange,
}: {
  value: string;
  hint: boolean;
  error?: string;
  disabled?: boolean;
  onChange: (link: string) => void;
}) {
  return (
    <div
      id="intake-prd"
      role="group"
      aria-labelledby="intake-prd-label"
      aria-describedby={hint ? "intake-prd-hint" : undefined}
      className={styles.field}
    >
      <p id="intake-prd-label" className="text-sm font-medium">
        {PRD_LABEL}
      </p>
      {hint && (
        <p id="intake-prd-hint" className="text-sm text-muted-foreground">
          {PRD_HINT}
        </p>
      )}
      {value && <PrdLink url={value} />}
      <div className={styles.row}>
        <PrdLinkPopover
          value={value}
          disabled={disabled}
          invalid={Boolean(error)}
          onSave={(link) => {
            onChange(link);
            return null;
          }}
        />
      </div>
      <FieldError id="intake-prd-error">{error}</FieldError>
    </div>
  );
}
