"use client";
// PROTOTYPE (#492), throwaway: the searchable list the popup, inline and side-panel variants share, so they differ
// only in where the list opens. Focus stays in the search; arrows move a highlight (aria-activedescendant), Enter
// picks it, Home and End jump. Rows have room for how each metric is counted, which today's dropdown can't show.

import { useEffect, useId, useRef, useState } from "react";
import { ArrowUpRight, Check, Plus } from "lucide-react";
import { SearchField } from "@/components/arc/search-field/search-field";
import { Button } from "@/components/arc/button/button";
import { GuidedMetricForm } from "@/components/metrics/guided-metric-form";
import type { MetricDefinitionValues } from "@/components/metrics/metric-definition-form";
import { metricUnitName, type MetricChoice } from "@/lib/metric-definition-rules";
import { activeMetricNamed, inlineAddName, metricPickerOptions } from "@/components/requests/measurement-metric-picker";
import type { MetricLibrary } from "@/components/requests/use-metric-library";
import s from "./prototype.module.css";

export type ListProps = {
  library: MetricLibrary;
  selectedId: string | null;
  guardrail: boolean;
  onPick: (metric: MetricChoice) => void;
  onAdd: (name: string) => void;
  /** Inline only: how many rows show before "Show all"; the rest wait. */
  firstRows?: number;
  /** The variant's container scrolls the list (popup, side panel), or the Request form does (inline). */
  scroll: "own" | "form";
  onEscape?: () => void;
};

export function MetricList({ library, selectedId, guardrail, onPick, onAdd, firstRows, scroll, onEscape }: ListProps) {
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
  const matches = metricPickerOptions(library.metrics, query, selectedId);
  const capped = firstRows && !all && !query.trim() ? matches.slice(0, firstRows) : matches;
  const addName = library.canAddMetrics ? inlineAddName(library.metrics, query) : null;
  const keys = [...capped.map((metric) => metric.id), ...(addName ? ["add"] : [])];
  const [active, setActive] = useState<string | null>(null);
  const current =
    active && keys.includes(active)
      ? active
      : ((selectedId && keys.includes(selectedId) ? selectedId : keys[0]) ?? null);
  const id = useId();
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    list.current?.querySelector(`[data-key="${current}"]`)?.scrollIntoView({ block: "nearest" });
  }, [current]);

  const choose = (key: string | null) => {
    if (key === "add" && addName) onAdd(addName);
    const metric = capped.find((option) => option.id === key);
    if (metric) onPick(metric);
  };
  const move = (by: number | "first" | "last") => {
    if (!keys.length) return;
    const at = current ? keys.indexOf(current) : -1;
    const next = by === "first" ? 0 : by === "last" ? keys.length - 1 : Math.min(keys.length - 1, Math.max(0, at + by));
    setActive(keys[next]);
  };
  const typed = query.trim().replace(/\s+/g, " ");

  return (
    <div className={s.list} data-scroll={scroll}>
      <div className={s.listSearch}>
        <SearchField
          label={guardrail ? "Search for a guardrail metric" : "Search the Metrics library"}
          hideLabel
          placeholder="Search metrics…"
          autoFocus
          value={query}
          onValueChange={(value) => {
            setQuery(value);
            setActive(null);
          }}
          role="combobox"
          aria-expanded="true"
          aria-controls={id}
          aria-activedescendant={current ? `${id}-${current}` : undefined}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            const steps: Record<string, number | "first" | "last"> = {
              ArrowDown: 1,
              ArrowUp: -1,
              PageDown: 8,
              PageUp: -8,
              Home: "first",
              End: "last",
            };
            if (event.key in steps && (event.key.startsWith("Arrow") || event.key.startsWith("Page") || !query)) {
              event.preventDefault();
              move(steps[event.key]);
            } else if (event.key === "Enter") {
              event.preventDefault();
              choose(current);
            } else if (event.key === "Escape" && onEscape) {
              event.preventDefault();
              event.stopPropagation();
              onEscape();
            }
          }}
        />
      </div>
      <ul
        ref={list}
        id={id}
        role="listbox"
        aria-label={guardrail ? "Guardrail metrics" : "Metrics"}
        className={s.options}
      >
        {capped.map((metric) => (
          <li
            key={metric.id}
            id={`${id}-${metric.id}`}
            data-key={metric.id}
            role="option"
            aria-selected={metric.id === selectedId}
            data-active={metric.id === current || undefined}
            className={s.option}
            onPointerMove={() => setActive(metric.id)}
            onClick={() => onPick(metric)}
          >
            <Check className={s.check} data-selected={metric.id === selectedId} aria-hidden="true" />
            <span className={s.optionMain}>
              <span className={s.optionName}>{metric.name}</span>
              {metric.howCounted && <span className={s.optionHow}>{metric.howCounted}</span>}
            </span>
            <span className={s.optionUnit}>{metricUnitName(metric.unit)}</span>
          </li>
        ))}
        {addName && (
          <li
            id={`${id}-add`}
            data-key="add"
            role="option"
            aria-selected={false}
            data-active={current === "add" || undefined}
            className={s.option}
            onPointerMove={() => setActive("add")}
            onClick={() => onAdd(addName)}
          >
            <Plus className={s.check} data-selected="true" aria-hidden="true" />
            <span className={s.optionMain}>
              <span className={s.optionName}>{`Add “${addName}” to the Metrics library`}</span>
            </span>
          </li>
        )}
      </ul>
      {capped.length < matches.length && (
        <Button type="button" size="sm" variant="ghost" className={s.showAll} onClick={() => setAll(true)}>
          {`Show all ${matches.length} metrics`}
        </Button>
      )}
      {!matches.length && (
        <p className={s.empty} role="status">
          {typed ? `No metric in the library is called “${typed}”.` : "The Metrics library has no metrics to pick yet."}
          {!library.canAddMetrics && " A Member or Admin can add it to the Metrics library."}
        </p>
      )}
      <div className={s.listFooter}>
        <span>{`${library.metrics.length} in the Metrics library`}</span>
        <a href="/settings/metrics" target="_blank" rel="noopener noreferrer" className={s.libraryLink}>
          Metrics library
          <ArrowUpRight data-icon-size="sm" aria-hidden="true" />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </div>
    </div>
  );
}

/** Adding a metric from the form, as today's picker does: the guided form, then the new metric is picked. */
export function AddMetric({
  name,
  library,
  onPicked,
  onCancel,
}: {
  name: string;
  library: MetricLibrary;
  onPicked: (metric: MetricChoice) => void;
  onCancel: () => void;
}) {
  const [offer, setOffer] = useState<MetricChoice | null>(null);
  async function submit(values: MetricDefinitionValues) {
    const known = activeMetricNamed(library.metrics, values.name);
    const result = known ? { ok: true as const, metric: known, existing: true } : await library.add(values);
    if ("error" in result) return result;
    if (result.existing) {
      setOffer(result.metric);
      return { error: "A metric with this name already exists. Review it below, or change the name." };
    }
    onPicked(result.metric);
    return { ok: true as const };
  }
  return (
    <div className={s.add}>
      <GuidedMetricForm initialName={name} onCancel={onCancel} onSubmit={submit} />
      {offer && (
        <div className={s.offer}>
          <p>{`${offer.name} · ${metricUnitName(offer.unit)}`}</p>
          {offer.howCounted && <p>{offer.howCounted}</p>}
          <Button type="button" onClick={() => onPicked(offer)}>
            Use this metric
          </Button>
        </div>
      )}
    </div>
  );
}
