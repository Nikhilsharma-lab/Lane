"use client";

import { ChipGroup } from "@/components/arc/chip-group/chip-group";
import type { RequestColumn } from "./columns";
import rowStyles from "../request-rows.module.css";

/** Display's Properties: one switch per part of a row, on both layouts (spec #715). The title always shows. */
export function DisplayProperties({
  columns,
  columnVisibility,
  onVisibilityChange,
}: {
  columns: RequestColumn[];
  columnVisibility: Record<string, boolean>;
  onVisibilityChange: (value: Record<string, boolean>) => void;
}) {
  return (
    <div>
      <p className={rowStyles.displayLabel}>Properties</p>
      <ChipGroup
        label="Visible properties"
        options={columns.filter((item) => item.key !== "title").map((item) => ({ value: item.key, label: item.label }))}
        value={columns
          .filter((item) => item.key !== "title" && columnVisibility[item.key] !== false)
          .map((item) => item.key)}
        onValueChange={(next) =>
          onVisibilityChange(
            Object.fromEntries(columns.map((item) => [item.key, item.key === "title" || next.includes(item.key)])),
          )
        }
      />
    </div>
  );
}
