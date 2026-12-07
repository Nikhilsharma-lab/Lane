"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { STANDARD_METRICS, type StandardMetric } from "@/lib/standard-metrics";
import { GuidedMetricForm } from "./guided-metric-form";
import type { MetricDefinitionValues, MetricFormResult } from "./metric-definition-form";
import { StandardMetricForm } from "./standard-metric-form";
import styles from "./metric-definition-form.module.css";

const OWN = "own";

/**
 * Settings → Metrics' Add metric (#529, variant D of #495). Settings has no picker list, so Add opens on the seven
 * Standard metrics, always all seven, then "Describe your own". A Standard metric opens its questions, and "Describe
 * your own" the one-page Add (#528); both have Back to this list. `onView` hears the Standard metric being answered,
 * so the dialog can take its name as the title.
 */
export function AddMetricStart({
  onSubmit,
  onSaved,
  onCancel,
  onView,
  onPendingChange,
}: {
  onSubmit: (values: MetricDefinitionValues) => Promise<MetricFormResult>;
  onSaved?: () => void;
  onCancel: () => void;
  onView?: (metric: StandardMetric | null) => void;
  onPendingChange?: (pending: boolean) => void;
}) {
  const [view, setView] = useState<StandardMetric | typeof OWN | null>(null);
  /** The row a view was opened from, which has focus again on Back. */
  const [from, setFrom] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!view && from) list.current?.querySelector<HTMLElement>(`[data-start="${from}"]`)?.focus();
  }, [view, from]);
  const go = (next: StandardMetric | typeof OWN | null) => {
    if (next) setFrom(next === OWN ? OWN : next.key);
    setView(next);
    onView?.(next === OWN ? null : next);
  };
  const back = () => go(null);
  const shared = { onSubmit, onSaved, onCancel, onPendingChange, onBack: back };

  if (view === OWN) return <GuidedMetricForm {...shared} />;
  if (view) return <StandardMetricForm metric={view} {...shared} />;
  const row = (key: string, name: string, line: string, open: () => void) => (
    <li key={key}>
      <button type="button" className={styles.start} data-start={key} onClick={open}>
        <span className={styles.startMain}>
          <span className={styles.startName}>{name}</span>
          <span className={styles.startLine}>{line}</span>
        </span>
        <ChevronRight data-icon-size="sm" aria-hidden="true" />
      </button>
    </li>
  );
  return (
    <div ref={list} className={styles.form}>
      <p className={styles.note}>Pick the closest standard metric, or describe your own.</p>
      <ul className={styles.starts}>
        {STANDARD_METRICS.map((metric) => row(metric.key, metric.name, metric.line, () => go(metric)))}
        {row(OWN, "Describe your own", "A few questions about what to count.", () => go(OWN))}
      </ul>
      <div className={styles.actions}>
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
