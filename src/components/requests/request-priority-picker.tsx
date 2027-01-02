"use client";

import { Button } from "@/components/arc/button/button";
import { Select } from "@/components/arc/select/select";
import { REQUEST_PRIORITY_LABELS, type RequestPriority } from "@/lib/request-constants";
import { PriorityGlyph } from "./row-presentation";
import { priorityOptions } from "./priority-options";
import styles from "./request-property-pickers.module.css";

export function RequestPriorityPicker({
  value,
  onChange,
  disabled,
  className,
  quiet = false,
}: {
  value: RequestPriority;
  onChange: (value: RequestPriority) => void;
  disabled: boolean;
  className?: string;
  /** The side panel's value (spec #715, #720): a ghost trigger that reads as the glyph and text at rest and fills on
   * hover and focus, never a chip. */
  quiet?: boolean;
}) {
  return (
    <Select
      className={className}
      label="Priority"
      value={value}
      disabled={disabled}
      options={priorityOptions}
      onValueChange={(next) => onChange(next as RequestPriority)}
      onContentKeyDown={(event) => event.stopPropagation()}
      trigger={
        <Button
          type="button"
          className={styles.trigger}
          variant={quiet ? "ghost" : "secondary"}
          size="sm"
          morph={quiet ? "plain" : undefined}
          disabled={disabled}
          aria-label={`Priority: ${REQUEST_PRIORITY_LABELS[value]}`}
        >
          <span className={styles.chipContent} data-priority={value}>
            <PriorityGlyph priority={value} />
            <span className={styles.chipLabel}>{REQUEST_PRIORITY_LABELS[value]}</span>
          </span>
        </Button>
      }
    />
  );
}
