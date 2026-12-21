"use client";
// PROTOTYPE (#686), throwaway: the group header and the empty line in each direction. Never merge.
import type { ComponentProps } from "react";
import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import { Tooltip } from "@/components/arc/tooltip/tooltip";
import { KeyCap } from "@/components/keyboard/key-caps";
import buttonStyles from "@/components/arc/button/button.module.css";
import { NewRequestLink } from "../new-request-link";
import { ListEmptyState } from "../list-empty-state-view";
import { requestCount } from "../request-row-label";
import type { ListGroup } from "../list-view-model";
import type { useRequestGrid } from "../use-request-grid";
import rowStyles from "../request-rows.module.css";
import own from "./proto-group.module.css";

/** D10: the group's name and a number; the full words stay in its accessible name. */
export function ProtoGroupHeader({
  variant,
  group,
  collapsed,
  id,
  grid,
  addable,
}: {
  variant: number;
  group: ListGroup;
  collapsed: boolean;
  id: string;
  grid: ReturnType<typeof useRequestGrid>;
  addable: boolean;
}) {
  const headerKey = `g:${group.key}`;
  const count = requestCount(group.count);
  const add = (
    <Tooltip
      morph="plain"
      content={
        <>
          New Request<KeyCap className={rowStyles.tipKey}>C</KeyCap>
        </>
      }
    >
      <NewRequestLink
        tabIndex={grid.tabbable === headerKey ? 0 : -1}
        className={`${buttonStyles.button} ${buttonStyles.ghost} ${buttonStyles.iconCircle} ${own.add}`}
        aria-label="New Request"
      >
        <Plus aria-hidden="true" />
      </NewRequestLink>
    </Tooltip>
  );
  return (
    <div
      role="row"
      aria-level={1}
      aria-expanded={!collapsed}
      aria-label={`${group.label}, ${count}`}
      tabIndex={grid.tabbable === headerKey ? 0 : -1}
      data-grid-row={headerKey}
      data-v={variant}
      className={`${rowStyles.groupRow} ${own.header}`}
    >
      <div role="gridcell" className={own.cell}>
        <h2 className={own.heading}>
          <button
            type="button"
            tabIndex={-1}
            className={own.button}
            aria-expanded={!collapsed}
            aria-controls={id}
            aria-label={`${collapsed ? "Expand" : "Collapse"} ${group.label} group`}
            onClick={() => grid.toggleGroup(group.key, !collapsed)}
          >
            {collapsed ? <ChevronRight aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
            <span className={own.name}>{group.label}</span>
            <span className={own.count}>{group.count}</span>
          </button>
        </h2>
      </div>
      {/* L11: every header keeps the add slot's width, so the counts line up down the list. */}
      <div role="gridcell" className={own.addCell}>
        {addable && add}
      </div>
    </div>
  );
}

/** D11: the empty line's glyph in the muted ink, so "Nothing is Closed yet" never reads as a success. Inbox drops it. */
export function ProtoEmptyState({ variant, ...props }: { variant: number } & ComponentProps<typeof ListEmptyState>) {
  return (
    <div className={own.empty} data-v={variant}>
      <ListEmptyState {...props} />
    </div>
  );
}
