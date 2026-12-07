"use client";

import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { SearchField } from "@/components/arc/search-field/search-field";
import { Placeholder } from "@/components/loading/placeholder";
import type { MetricChoice } from "@/lib/metric-definition-rules";
import { standardMetricsMatching, standardMetricsOf, type StandardMetric } from "@/lib/standard-metrics";
import {
  ADD_ROW,
  addRowName,
  highlightedRow,
  METRICS_PAGE,
  MetricOptionList,
  metricPickerOptions,
  rowAfterKey,
  rowKeys,
  standardRow,
} from "./metric-popup-options";
import type { MetricLibrary } from "./use-metric-library";
import styles from "./metric-popup.module.css";

/**
 * The metric popup's list view (#526, as prototyped in #492): the search, the rows, and the footer with the library's
 * count and link. Focus stays in the search; ↑ ↓, Page Up/Down and Home/End move a highlight, Enter picks it. The
 * popup owns the query, so it survives a trip to Add and back.
 */
export function MetricPopupList({
  library,
  query,
  onQueryChange,
  selectedId,
  guardrail,
  searchRef,
  onPick,
  onStandard,
  onAdd,
}: {
  library: MetricLibrary;
  query: string;
  onQueryChange: (query: string) => void;
  selectedId: string | null;
  guardrail: boolean;
  searchRef: RefObject<HTMLInputElement | null>;
  onPick: (choice: MetricChoice) => void;
  onStandard: (metric: StandardMetric) => void;
  onAdd: (name: string) => void;
}) {
  const [moved, setMoved] = useState<string | null>(null);
  const listId = useId();
  const scroll = useRef<HTMLDivElement>(null);
  const shown = library.status === "ready" ? metricPickerOptions(library.metrics, query, selectedId) : [];
  const addName = addRowName(library, query);
  const standards =
    library.status === "ready" ? standardMetricsMatching(standardMetricsOf(library.standardMetrics), query) : [];
  const keys = rowKeys(shown, standards, addName);
  const current = highlightedRow(keys, moved, selectedId);
  // The list shows the highlight when it opens and when the keys move it; a pointer's highlight stays put.
  const reveal = (key: string | null) =>
    scroll.current?.querySelector(`[data-key="${key}"]`)?.scrollIntoView({ block: "nearest" });
  const opened = useRef(current);
  useEffect(() => {
    scroll.current?.querySelector(`[data-key="${opened.current}"]`)?.scrollIntoView({ block: "nearest" });
  }, []);

  const choose = (key: string | null) => {
    if (key === ADD_ROW && addName) onAdd(addName);
    const metric = shown.find((option) => option.id === key);
    if (metric) onPick(metric);
    const standard = standards.find((option) => standardRow(option) === key);
    if (standard) onStandard(standard);
  };
  const typed = query.trim().replace(/\s+/g, " ");
  const count = library.metrics.filter((metric) => !metric.archived).length;

  return (
    <div className={styles.view}>
      <div className={styles.search}>
        <SearchField
          ref={searchRef}
          label="Search the Metrics library"
          hideLabel
          placeholder="Search metrics…"
          maxLength={120}
          value={query}
          onValueChange={(value) => {
            onQueryChange(value);
            setMoved(null);
          }}
          role="combobox"
          aria-expanded="true"
          aria-autocomplete="list"
          aria-controls={listId}
          aria-activedescendant={current ? `${listId}-${current}` : undefined}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            const next = rowAfterKey(keys, current, event.key, query);
            if (next !== undefined) {
              event.preventDefault();
              if (next) setMoved(next);
              reveal(next);
            } else if (event.key === "Enter") {
              event.preventDefault();
              choose(current);
            }
          }}
        />
      </div>
      <div ref={scroll} className={styles.scroll} aria-busy={library.status === "loading" || undefined}>
        <MetricOptionList
          id={listId}
          guardrail={guardrail}
          options={shown}
          standards={standards}
          selectedId={selectedId}
          highlighted={current}
          addName={addName}
          onPick={onPick}
          onStandard={onStandard}
          onAdd={onAdd}
          onHighlight={setMoved}
        />
        <div className={styles.status}>
          {library.status === "loading" && <Placeholder label="Loading the Metrics library" lines={1} />}
          {library.status === "error" && (
            <>
              <p role="alert">{library.error}</p>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  searchRef.current?.focus();
                  library.reload();
                }}
              >
                Try again
              </Button>
            </>
          )}
          {library.status === "ready" && !shown.length && !standards.length && (
            <p role="status">
              {typed
                ? `No metric in the library is called “${typed}”.`
                : "The Metrics library has no metrics to pick yet."}
              {!library.canAddMetrics && " A Member or Admin can add it to the Metrics library."}
            </p>
          )}
        </div>
      </div>
      <div className={styles.footer}>
        <span>{library.status === "ready" && `${count} in the Metrics library`}</span>
        {library.canOpenLibrary && (
          <a className={styles.libraryLink} href={METRICS_PAGE} target="_blank" rel="noopener noreferrer">
            Metrics library
            <ArrowUpRight data-icon-size="sm" aria-hidden="true" />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        )}
      </div>
    </div>
  );
}
