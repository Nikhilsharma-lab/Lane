"use client";

import { DropdownMenu } from "@/components/arc/dropdown-menu/dropdown-menu";
import { Button } from "@/components/arc/button/button";
import { Check, ChevronDown } from "lucide-react";
import { StatusViewIcon } from "./status-view-icon";
import {
  REQUEST_STATUS_FILTERS,
  REQUEST_STATUS_FILTER_LABELS,
  isRequestStatusFilter,
  type RequestStatusFilter,
} from "@/lib/request-workspace";
import { requestCount } from "../request-row-label";
import styles from "./data-table-toolbar.module.css";

/**
 * Spec #715 (#717): the status view is one menu button at every width: the view's glyph, its whole name, its count
 * (heard in words) and a chevron. The menu lists All, the five journey statuses and Due soon or overdue (#133), each
 * with its glyph and its count within the shown Project (`statusViewCounts`), as radios with the current one checked
 * (A29), so it never changes shape as the list narrows.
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
  const choose = (value: string) => {
    if (isRequestStatusFilter(value) && value !== filter) onStatusChange(value);
  };
  return (
    <div className={styles.statusMenu} role="group" aria-label="Request status">
      <DropdownMenu
        label="Request status"
        trigger={
          <Button variant="ghost" size="sm" morph="plain" className={styles.statusButton}>
            <StatusViewIcon view={filter} aria-hidden="true" />
            <span className={styles.statusName}>{REQUEST_STATUS_FILTER_LABELS[filter]}</span>
            <span className={styles.statusCount} aria-hidden="true">
              {counts[filter]}
            </span>
            <span className={styles.srOnly}>{requestCount(counts[filter])}</span>
            <ChevronDown aria-hidden="true" className={styles.statusChevron} />
          </Button>
        }
        items={REQUEST_STATUS_FILTERS.map((view) => ({
          label: REQUEST_STATUS_FILTER_LABELS[view],
          icon: <StatusViewIcon view={view} />,
          hint: counts[view],
          checked: view === filter,
          // Every row keeps the check's place, so the counts line up down the menu.
          trailingIcon: view === filter ? <Check /> : <span />,
          onSelect: () => choose(view),
        }))}
      />
    </div>
  );
}
