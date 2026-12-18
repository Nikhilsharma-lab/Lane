"use client";

import { memo, useDeferredValue, useLayoutEffect, useRef, useState } from "react";
import { ChipGroup } from "@/components/arc/chip-group/chip-group";
import { DropdownMenu } from "@/components/arc/dropdown-menu/dropdown-menu";
import { Check } from "lucide-react";
import { StatusViewIcon } from "./status-view-icon";
import {
  REQUEST_STATUS_FILTERS,
  REQUEST_STATUS_FILTER_LABELS,
  isRequestStatusFilter,
  type RequestStatusFilter,
} from "@/lib/request-workspace";
import styles from "./data-table-toolbar.module.css";

type StatusView = { value: RequestStatusFilter; label: string };
const viewOf = (value: RequestStatusFilter): StatusView => ({ value, label: REQUEST_STATUS_FILTER_LABELS[value] });

/** All, the five journey statuses and Due soon or overdue (#133). */
export const statusViews: StatusView[] = REQUEST_STATUS_FILTERS.map(viewOf);

const GAP = 8; // the chip group's --space-2 gap
const noop = () => {};

/** Invisible, inert copy of the full row: the source of natural widths. */
const MeasureCopy = memo(function MeasureCopy({
  views,
  selected,
}: {
  views: StatusView[];
  selected: RequestStatusFilter;
}) {
  return (
    <>
      <ChipGroup
        label="Status views (measurement)"
        options={views}
        value={[selected]}
        multiple={false}
        onValueChange={noop}
      />
      <span data-status-more className={styles.statusMore}>
        <DropdownMenu label="3 more" items={[]} />
      </span>
    </>
  );
});

/** The status views stay on one row. Views that no longer fit fold into a
 * "N more" menu from the right, the current view is never hidden, and at the
 * narrowest widths the current view itself opens the menu. Widths come from an
 * inert copy of the full row that is never squeezed, so a folded row can
 * always grow back. Until the first measure (a server render, before
 * hydration) the row is one clipped line, so folding never moves the list. */
export function StatusPills({
  filter,
  onStatusChange,
}: {
  filter: RequestStatusFilter;
  onStatusChange: (value: RequestStatusFilter) => void;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const measure = useRef<HTMLDivElement>(null);
  // #296: the copy's check moves a frame after the click, so a click renders and measures one chip row, not two.
  const measuredSelection = useDeferredValue(filter);
  const [fit, setFit] = useState(statusViews.length);
  const [measured, setMeasured] = useState(false);

  const current = statusViews.find((view) => view.value === filter) ?? statusViews[0];
  const visible =
    fit >= statusViews.length
      ? statusViews
      : (() => {
          const shown = statusViews.slice(0, fit);
          if (fit > 0 && !shown.includes(current)) shown[fit - 1] = current;
          return shown;
        })();
  const hidden = statusViews.filter((view) => !visible.includes(view));

  useLayoutEffect(() => {
    const node = frame.current,
      sample = measure.current;
    if (!node || !sample) return;
    const compute = () => {
      const chips = Array.from(
        sample.querySelectorAll<HTMLElement>("button[data-chip]"),
        (chip) => chip.getBoundingClientRect().width,
      );
      const trigger =
        sample.querySelector<HTMLElement>("[data-status-more] button")?.getBoundingClientRect().width ?? 0;
      if (chips.length !== statusViews.length || !trigger) return;
      setMeasured(true);
      const available = node.clientWidth;
      const total = chips.reduce((sum, width, index) => sum + width + (index ? GAP : 0), 0);
      if (total <= available) {
        setFit(statusViews.length);
        return;
      }
      // Fold from the right until the shown chips and the menu trigger fit.
      let used = 0,
        count = 0;
      for (const [index, width] of chips.entries()) {
        const next = used + (index ? GAP : 0) + width;
        if (next + GAP + trigger > available) break;
        used = next;
        count = index + 1;
      }
      setFit(count);
    };
    compute();
    const observer = new ResizeObserver(compute);
    observer.observe(node);
    observer.observe(sample); // font swaps and selection changes resize the sample
    return () => observer.disconnect();
  }, []);

  const choose = (value: string) => {
    if (isRequestStatusFilter(value) && value !== filter) onStatusChange(value);
  };
  // A29: each view keeps its glyph, as in Add filter, and the current one is checked, for assistive technology too.
  const menu = (items: StatusView[]) =>
    items.map((view) => ({
      label: view.label,
      icon: <StatusViewIcon view={view.value} />,
      checked: view.value === filter,
      trailingIcon: view.value === filter ? <Check /> : undefined,
      onSelect: () => choose(view.value),
    }));

  return (
    <div
      ref={frame}
      className={styles.statusRow}
      data-measured={measured || undefined}
      role="group"
      aria-label="Request status"
    >
      {fit === 0 ? (
        <span data-status-more className={styles.statusMore}>
          <DropdownMenu label={current.label} items={menu(statusViews)} />
        </span>
      ) : (
        <>
          <ChipGroup
            label="Status views"
            className={styles.statusChips}
            options={visible}
            value={[filter]}
            multiple={false}
            onValueChange={(values) => choose(values[0] ?? "all")}
          />
          {hidden.length > 0 && (
            <span data-status-more className={styles.statusMore}>
              <DropdownMenu label={`${hidden.length} more`} items={menu(hidden)} />
            </span>
          )}
        </>
      )}
      <div ref={measure} className={styles.statusMeasure} aria-hidden="true" inert>
        <MeasureCopy views={statusViews} selected={measuredSelection} />
      </div>
    </div>
  );
}
