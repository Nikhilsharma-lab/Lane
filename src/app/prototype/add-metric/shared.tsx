"use client";
// PROTOTYPE (#495), throwaway: what every Add view shares. Saving goes to the in-memory library; a name the library
// already has picks that metric instead, with "Your team already measures this" (#494, point 5) and no error.

import { useState } from "react";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import type { MetricDefinitionValues } from "@/components/metrics/metric-definition-form";
import type { MetricLibrary } from "@/components/requests/use-metric-library";
import { activeMetricNamed } from "@/components/requests/measurement-metric-picker";
import { metricUnitName, type MetricChoice } from "@/lib/metric-definition-rules";
import form from "@/components/metrics/metric-definition-form.module.css";
import s from "./add-metric.module.css";

export type AddProps = {
  initialName: string;
  library: MetricLibrary;
  onPicked: (metric: MetricChoice) => void;
  onCancel: () => void;
  /** Where the Add view is: the metric popup over the Request form, or Settings → Metrics. */
  host: "request" | "settings";
};

export function useSave(library: MetricLibrary, onPicked: (metric: MetricChoice) => void) {
  const [pending, setPending] = useState(false);
  async function save(values: MetricDefinitionValues | null, name: string) {
    const known = activeMetricNamed(library.metrics, name);
    if (known) return onPicked(known);
    if (!values) return;
    setPending(true);
    const result = await library.add(values);
    setPending(false);
    if ("metric" in result) onPicked(result.metric);
  }
  return { save, pending };
}

export function NameField({
  value,
  onChange,
  library,
  description,
  error,
}: {
  value: string;
  onChange: (value: string) => void;
  library: MetricLibrary;
  description?: string;
  error?: string;
}) {
  const known = activeMetricNamed(library.metrics, value);
  return (
    <div className={s.nameField}>
      <Input
        label="Name"
        description={description}
        value={value}
        maxLength={120}
        onChange={(event) => onChange(event.target.value)}
        error={error}
        autoComplete="off"
        spellCheck={false}
        data-1p-ignore
      />
      {known && (
        <div className={s.known} role="status">
          <strong>Your team already measures this.</strong>
          <span>{`${known.name} · ${metricUnitName(known.unit)}`}</span>
          {known.howCounted && <span>{known.howCounted}</span>}
        </div>
      )}
    </div>
  );
}

export function Preview({ howCounted }: { howCounted: string | null }) {
  if (!howCounted) return null;
  return (
    <section className={form.savedDefinition} aria-label="Definition preview" aria-live="polite">
      <strong>Your team will measure</strong>
      <p>{howCounted}</p>
    </section>
  );
}

export function Actions({
  host,
  pending,
  usesExisting,
  onBack,
  onCancel,
}: {
  host: AddProps["host"];
  pending: boolean;
  usesExisting: boolean;
  onBack?: () => void;
  onCancel: () => void;
}) {
  return (
    <div className={form.actions}>
      {onBack && (
        <Button type="button" variant="ghost" className={form.back} disabled={pending} onClick={onBack}>
          Back
        </Button>
      )}
      <Button type="button" variant="secondary" disabled={pending} onClick={onCancel}>
        Cancel
      </Button>
      <Button type="submit" loading={pending}>
        {usesExisting ? "Use this metric" : host === "request" ? "Add and pick" : "Add metric"}
      </Button>
    </div>
  );
}

export const LATER_NOTE =
  "No numbers needed yet. You enter measured values on a Request; Lane doesn’t track these events for you.";
