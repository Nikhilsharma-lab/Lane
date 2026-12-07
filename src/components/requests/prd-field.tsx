"use client";
import { FieldError } from "@/components/forms/field-error";
import { PRD_HINT, PRD_LABEL } from "@/lib/request-prd";
import { PrdFileName } from "./prd-file-name";
import { PrdLink } from "./prd-link";
import { PrdLinkPopover } from "./prd-link-popover";
import styles from "./prd.module.css";

/**
 * The Request form's "PRD or brief" field (#532), under the Goal cards for a Metric or a Pass/fail check, and in the
 * same spot on a Guest's form without the hint. Optional while writing; the value lives outside the goal, so switching
 * to No measurable impact hides the field and keeps what was entered. The PRD is a link or a file (#533): a chosen
 * file uploads as the PRD after saving, with the attachments.
 */
export function PrdField({
  value,
  fileName = null,
  hint,
  error,
  disabled,
  onChange,
  onFile,
}: {
  value: string;
  /** The PRD file's name: one chosen here, or the saved one an Edit keeps. */
  fileName?: string | null;
  hint: boolean;
  error?: string;
  disabled?: boolean;
  onChange: (link: string) => void;
  onFile: (file: File) => void;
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
      {value ? <PrdLink url={value} /> : fileName && <PrdFileName name={fileName} />}
      <div className={styles.row}>
        <PrdLinkPopover
          value={value}
          fileName={fileName}
          disabled={disabled}
          invalid={Boolean(error)}
          onSave={(link) => {
            onChange(link);
            return null;
          }}
          onFile={(file) => {
            onFile(file);
            return null;
          }}
        />
      </div>
      <FieldError id="intake-prd-error">{error}</FieldError>
    </div>
  );
}
