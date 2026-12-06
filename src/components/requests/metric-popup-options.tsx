import { Check, Plus } from "lucide-react";
import { metricUnitName, type MetricChoice } from "@/lib/metric-definition-rules";
import styles from "./metric-popup.module.css";

/** The Metrics page, which the metric popup links to (#198). */
export const METRICS_PAGE = "/settings/metrics";

const plain = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();

/**
 * The definitions the popup lists for what's typed (#198): active ones whose name contains the typed text, ignoring
 * case and extra spaces, and nothing that only looks similar. An archived definition shows only while it is the one
 * selected (already saved on the Request), first.
 */
export function metricPickerOptions(
  metrics: readonly MetricChoice[],
  query: string,
  selectedId: string | null,
): MetricChoice[] {
  const wanted = plain(query);
  const matches = (metric: MetricChoice) => plain(metric.name).includes(wanted);
  const kept = metrics.filter((metric) => metric.archived && metric.id === selectedId && matches(metric));
  return [...kept, ...metrics.filter((metric) => !metric.archived && matches(metric))];
}

/** The active definition with exactly this name, ignoring case and extra spaces (#199). */
export function activeMetricNamed(metrics: readonly MetricChoice[], name: string): MetricChoice | null {
  return metrics.find((metric) => !metric.archived && plain(metric.name) === plain(name)) ?? null;
}

/**
 * What the popup offers to add for what's typed (#199): the typed name, tidied. Nothing while nothing is typed, or
 * while any active definition matches it (#285, C11): the list shows those, so nobody adds a near-copy of one.
 */
export function inlineAddName(metrics: readonly MetricChoice[], query: string): string | null {
  const name = query.trim().replace(/\s+/g, " ");
  return name && !metrics.some((metric) => !metric.archived && plain(metric.name).includes(plain(name))) ? name : null;
}

/**
 * The name "Add 'X' to the Metrics library" offers (#526): only once the library has loaded, and only to someone the
 * server lets add metrics (Members and Admins; never Viewers or Guests).
 */
export function addRowName(
  library: { status: string; metrics: readonly MetricChoice[]; canAddMetrics: boolean },
  query: string,
): string | null {
  return library.status === "ready" && library.canAddMetrics ? inlineAddName(library.metrics, query) : null;
}

/** The row "Add 'X' to the Metrics library" is known by among the metrics' ids. */
export const ADD_ROW = "add";

/** The row Enter picks: the one the keys or the pointer moved to, else the selected metric, else the first. */
export function highlightedRow(keys: readonly string[], moved: string | null, selectedId: string | null) {
  if (moved && keys.includes(moved)) return moved;
  return (selectedId && keys.includes(selectedId) ? selectedId : keys[0]) ?? null;
}

const STEPS: Record<string, number | "first" | "last"> = {
  ArrowDown: 1,
  ArrowUp: -1,
  PageDown: 8,
  PageUp: -8,
  Home: "first",
  End: "last",
};

/**
 * Where a key in the search moves the highlight (#492): ↑ ↓ by one row, Page Up/Down by eight, Home and End to the
 * ends while nothing is typed (with text they move the caret). It stops at the ends. Undefined: the key isn't the
 * list's.
 */
export function rowAfterKey(keys: readonly string[], current: string | null, key: string, query: string) {
  const step = STEPS[key];
  if (step === undefined || (typeof step === "string" && query)) return undefined;
  if (!keys.length) return null;
  const at = current ? keys.indexOf(current) : -1;
  if (step === "first") return keys[0];
  if (step === "last") return keys[keys.length - 1];
  return keys[Math.min(keys.length - 1, Math.max(0, at + step))];
}

/**
 * The popup's list (#526): the library's metrics, then "Add 'X' to the Metrics library" when there's one to offer.
 * Each row shows the name and unit with how it's counted under the name. Rows never take focus: the search keeps it
 * and one row is highlighted. The Pass/fail check is its own Goal card (#525), never a row here.
 */
export function MetricOptionList({
  id,
  guardrail = false,
  options,
  selectedId,
  highlighted,
  addName = null,
  onPick,
  onAdd,
  onHighlight,
}: {
  id: string;
  guardrail?: boolean;
  options: MetricChoice[];
  selectedId: string | null;
  /** The row the keys or the pointer moved to, if any. */
  highlighted: string | null;
  /** The name the add row offers to add (#199), or null when there's nothing to offer. */
  addName?: string | null;
  onPick: (choice: MetricChoice) => void;
  onAdd?: (name: string) => void;
  onHighlight: (key: string) => void;
}) {
  const keys = [...options.map((option) => option.id), ...(addName ? [ADD_ROW] : [])];
  const current = highlightedRow(keys, highlighted, selectedId);
  const row = (key: string) => ({
    id: `${id}-${key}`,
    "data-key": key,
    "data-highlighted": key === current || undefined,
    className: styles.row,
    // A press leaves focus in the search.
    onMouseDown: (event: React.MouseEvent) => event.preventDefault(),
    onPointerMove: () => key !== current && onHighlight(key),
  });
  return (
    <ul id={id} role="listbox" aria-label={guardrail ? "Guardrail metrics" : "Metrics"} className={styles.options}>
      {options.map((option) => {
        const selected = option.id === selectedId;
        return (
          <li
            key={option.id}
            {...row(option.id)}
            role="option"
            aria-selected={selected}
            aria-label={option.archived ? `${option.name}, archived` : option.name}
            aria-describedby={`${id}-${option.id}-unit${option.howCounted ? ` ${id}-${option.id}-how` : ""}`}
            onClick={() => onPick(option)}
          >
            <Check className={styles.check} data-selected={selected} aria-hidden="true" />
            <span className={styles.rowMain}>
              <span className={styles.rowName}>
                <span className={styles.cut} title={option.name}>
                  {option.name}
                </span>
                {option.archived && <span className={styles.tag}>Archived</span>}
              </span>
              {option.howCounted && (
                <span id={`${id}-${option.id}-how`} className={styles.how} title={option.howCounted}>
                  {option.howCounted}
                </span>
              )}
            </span>
            <span id={`${id}-${option.id}-unit`} className={styles.unit}>
              {metricUnitName(option.unit)}
            </span>
          </li>
        );
      })}
      {addName && (
        <li {...row(ADD_ROW)} role="option" aria-selected={false} onClick={() => onAdd?.(addName)}>
          <Plus className={styles.check} data-selected="true" aria-hidden="true" />
          <span className={styles.rowMain}>
            <span className={styles.rowName}>
              <span className={styles.cut}>{`Add “${addName}” to the Metrics library`}</span>
            </span>
          </span>
        </li>
      )}
    </ul>
  );
}
