import type { ResultLine, ResultView } from "./impact-read-model";

/**
 * The totals rule (#201): one line per Metric definition, audience, platform and window. A result without a definition
 * (a Pass/fail check, or a metric the library can't place) lines up only with others of the same saved name, form and
 * unit, and never with a definition's results, even one with the same name.
 */
function lineKey(result: ResultView): unknown[] {
  const metric =
    result.definitionId === null
      ? ["saved", result.metric, result.form, result.unit]
      : ["definition", result.definitionId];
  return [...metric, result.audience, result.platform, result.window];
}

/** The same observation attributed to several Requests: one result, counted once. */
function sharedKey(result: ResultView): string {
  return JSON.stringify([
    ...lineKey(result),
    result.actual,
    result.verdict,
    result.observedFrom,
    result.observedTo,
    result.evidence.trim().toLowerCase(),
    result.guardrails.map((guardrail) => guardrail.actual),
  ]);
}

/** Percentages are labelled as percentage points and are never summed or averaged (spec US24). */
function isPercentage(unit: string): boolean {
  return ["%", "percent", "percentage", "percentage points", "percentage point"].includes(unit.trim().toLowerCase());
}

export function linesOf(results: ResultView[]): ResultLine[] {
  const shared = new Map<string, ResultView[]>();
  for (const result of [...results].sort((a, b) => a.requestNumber - b.requestNumber)) {
    const key = sharedKey(result);
    shared.set(key, [...(shared.get(key) ?? []), result]);
  }
  const distinct = [...shared.values()].map((group) => ({
    ...group[0],
    requests: group.map(({ requestId, requestNumber, title }) => ({ requestId, requestNumber, title })),
  }));

  const byLine = new Map<string, ResultView[]>();
  for (const result of distinct) {
    const key = JSON.stringify(lineKey(result));
    byLine.set(key, [...(byLine.get(key) ?? []), result]);
  }

  return [...byLine.values()].map((group) => {
    const first = group[0];
    // Only a line of a non-percentage unit is summed, and only when every result on it has a known change:
    // an unknown baseline or a new capability (no change) keeps the count but never a partial total (spec US37).
    const summable = first.form === "numeric" && !isPercentage(first.unit);
    const changes = group.flatMap((result) => (result.change === null ? [] : [result.change]));
    return {
      definitionId: first.definitionId,
      metric: first.metric,
      form: first.form,
      unit: first.unit,
      changeUnit: first.changeUnit,
      audience: first.audience,
      platform: first.platform,
      window: first.window,
      results: group,
      count: group.length,
      summed: summable
        ? {
            count: group.length,
            change: changes.length === group.length ? changes.reduce((sum, change) => sum + change, 0) : null,
          }
        : null,
      verdicts:
        first.form === "pass_fail"
          ? {
              good: group.filter((result) => result.verdict === "good").length,
              bad: group.filter((result) => result.verdict === "bad").length,
            }
          : null,
    };
  });
}
