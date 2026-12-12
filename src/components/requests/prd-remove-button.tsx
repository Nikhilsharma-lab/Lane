"use client";
import { useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Tooltip } from "@/components/arc/tooltip/tooltip";
import { PRD_REMOVE } from "@/lib/request-prd";
import detailStyles from "./detail.module.css";

/**
 * Remove on the PRD's row (#532, #533), in the Request form and on the Request page, so taking the PRD away doesn't
 * need its popover. `onRemove` answers whether it went; then focus moves to the PRD button (`focusId`), which stays
 * once the row has gone.
 */
export function PrdRemoveButton({
  focusId,
  disabled,
  onRemove,
}: {
  focusId: string;
  disabled?: boolean;
  onRemove: () => Promise<boolean> | boolean;
}) {
  const [removing, setRemoving] = useState(false);
  async function remove() {
    setRemoving(true);
    const removed = await onRemove();
    setRemoving(false);
    if (removed) document.getElementById(focusId)?.focus();
  }
  return (
    <Tooltip morph="plain" side="bottom" content={PRD_REMOVE}>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        morph="plain"
        className={detailStyles.iconButton}
        aria-label={PRD_REMOVE}
        disabled={disabled}
        loading={removing}
        onClick={() => void remove()}
      >
        <X strokeWidth={1.75} aria-hidden="true" />
      </Button>
    </Tooltip>
  );
}
