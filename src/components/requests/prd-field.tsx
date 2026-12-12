"use client";
import { Button } from "@/components/arc/button/button";
import { FieldError } from "@/components/forms/field-error";
import { PRD_HINT, PRD_LABEL, type ParentPrd, parentPrdOffer } from "@/lib/request-prd";
import { PrdFileName } from "./prd-file-name";
import { PrdLink } from "./prd-link";
import { PrdLinkPopover } from "./prd-link-popover";
import { PrdRemoveButton } from "./prd-remove-button";
import styles from "./prd.module.css";

const BUTTON_ID = "intake-prd-button";

/**
 * The Request form's "PRD or brief" field (#532), under the Goal cards for a Metric or a Pass/fail check, and in the
 * same spot on a Guest's form without the hint. Optional while writing; the value lives outside the goal, so switching
 * to No measurable impact hides the field and keeps what was entered. The PRD is a link or a file (#533): a chosen
 * file uploads as the PRD after saving, with the attachments. In a Follow-up's Edit Request, `parent` offers "Use the
 * PRD from ‹parent title›" while there is none (#535); `fromParent` says it was chosen, and the edit copies it on save.
 */
export function PrdField({
  value,
  fileName = null,
  hint,
  error,
  disabled,
  onChange,
  onFile,
  parent = null,
  fromParent = false,
  onUseParent,
}: {
  value: string;
  /** The PRD file's name: one chosen here, or the saved one an Edit keeps. */
  fileName?: string | null;
  hint: boolean;
  error?: string;
  disabled?: boolean;
  onChange: (link: string) => void;
  onFile: (file: File) => void;
  parent?: ParentPrd | null;
  fromParent?: boolean;
  onUseParent?: () => void;
}) {
  const link = fromParent && parent ? (parent.prdUrl ?? "") : value;
  const file = fromParent && parent ? (parent.file?.fileName ?? null) : fileName;
  // Removes a link, a file or the parent's PRD chosen here: an empty link clears all three.
  const remove = (
    <PrdRemoveButton
      focusId={BUTTON_ID}
      disabled={disabled}
      onRemove={() => {
        onChange("");
        return true;
      }}
    />
  );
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
      {link ? <PrdLink url={link} action={remove} /> : file && <PrdFileName name={file} action={remove} />}
      <div className={styles.row}>
        <PrdLinkPopover
          id={BUTTON_ID}
          value={link}
          fileName={file}
          disabled={disabled}
          invalid={Boolean(error)}
          onSave={(next) => {
            onChange(next);
            return null;
          }}
          onFile={(chosen) => {
            onFile(chosen);
            return null;
          }}
        />
        {parent && onUseParent && !link && !file && (
          <Button type="button" variant="secondary" size="sm" disabled={disabled} onClick={onUseParent}>
            {parentPrdOffer(parent.title)}
          </Button>
        )}
      </div>
      <FieldError id="intake-prd-error">{error}</FieldError>
    </div>
  );
}
