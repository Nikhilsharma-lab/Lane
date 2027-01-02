"use client";

import { Check, ChevronDown } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { DropdownMenu } from "@/components/arc/dropdown-menu/dropdown-menu";
import {
  REQUEST_STATUS_FILTERS,
  REQUEST_STATUS_FILTER_LABELS,
  type RequestStatusFilter,
} from "@/lib/request-workspace";
import { requestCount } from "../request-row-label";
import { StatusViewIcon } from "./status-view-icon";
import styles from "./data-table-toolbar.module.css";

/** A count drawn as a bare number and read in words ("Open (12 Requests)"). */
function Count({ value }: { value: number }) {
  return (
    <>
      <span aria-hidden="true" className={styles.statusCount}>
        {value}
      </span>
      <span className="sr-only">({requestCount(value)})</span>
    </>
  );
}

/**
 * Spec #715 (#717): the status filter is one Arc menu button at every width: the current view's glyph, its full name
 * (never cut), its count within the shown Project, and a chevron. The menu lists every view with its glyph and count,
 * and the current one is checked, for assistive technology too (A29).
 */
export function StatusMenu({
  filter,
  counts,
  onStatusChange,
}: {
  filter: RequestStatusFilter;
  counts: Record<RequestStatusFilter, number>;
  onStatusChange: (value: RequestStatusFilter) => void;
}) {
  const items = REQUEST_STATUS_FILTERS.map((view) => ({
    label: REQUEST_STATUS_FILTER_LABELS[view],
    icon: <StatusViewIcon view={view} />,
    meta: <Count value={counts[view]} />,
    checked: view === filter,
    trailingIcon: <Check className={styles.statusCheck} data-on={view === filter || undefined} />,
    onSelect: () => {
      if (view !== filter) onStatusChange(view);
    },
  }));
  return (
    <div role="group" aria-label="Request status" className={styles.statusRow}>
      <DropdownMenu
        label="Status views"
        items={items}
        align="start"
        trigger={
          <Button variant="ghost" size="sm" morph="plain" className={styles.statusButton} data-status-menu="">
            <StatusViewIcon view={filter} aria-hidden="true" />
            <span>{REQUEST_STATUS_FILTER_LABELS[filter]}</span>
            <Count value={counts[filter]} />
            <ChevronDown aria-hidden="true" className={styles.statusChevron} />
          </Button>
        }
      />
    </div>
  );
}
