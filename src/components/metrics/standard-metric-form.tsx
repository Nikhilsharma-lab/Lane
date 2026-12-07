"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Input } from "@/components/arc/input/input";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import type { MetricChoice, MetricUnit } from "@/lib/metric-definition-rules";
import {
  buildStandardMetric,
  standardCountingLine,
  startingUnit,
  suggestedStandardName,
  type StandardMetric,
} from "@/lib/standard-metrics";
import type { MetricDefinitionValues, MetricFormResult } from "./metric-definition-form";
import { MetricFormActions, NameOutcome, NumbersLaterNote } from "./metric-form-parts";
import styles from "./metric-definition-form.module.css";

const TIME_UNITS = [
  { value: "seconds", label: "Seconds" },
  { value: "minutes", label: "Minutes" },
];

/**
 * A Standard metric's questions (#529, wording from #495): its one line, its question (two for Conversion rate; Time on
 * task also seconds or minutes), a name that follows the answers until the person edits it, the counting line Lane
 * will save, the note and the actions. Saving makes an ordinary Metric definition. Used in the metric popup, where a
 * name the library already has offers that metric ("Use this metric"), and in Settings → Metrics' Add metric, with Back.
 */
export function StandardMetricForm({
  metric,
  existingNamed,
  onUseExisting,
  onSubmit,
  onSaved,
  onBack,
  onCancel,
  onPendingChange,
}: {
  metric: StandardMetric;
  /** The active definition already called this, if any: it is offered ("Use this metric") in place of adding (#495). */
  existingNamed?: (name: string) => MetricChoice | null;
  onUseExisting?: (metric: MetricChoice) => void;
  onSubmit: (values: MetricDefinitionValues) => Promise<MetricFormResult>;
  onSaved?: () => void;
  onBack?: () => void;
  onCancel: () => void;
  onPendingChange?: (pending: boolean) => void;
}) {
  const [answers, setAnswers] = useState(() => metric.questions.map(() => ""));
  const [unit, setUnit] = useState<MetricUnit>(startingUnit(metric));
  /** What the person typed over the suggested name; null while the name follows the answers. */
  const [typedName, setTypedName] = useState<string | null>(null);
  const [problems, setProblems] = useState<{ answers: Record<number, string>; name?: string }>({ answers: {} });
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) form.current?.querySelector<HTMLInputElement>("input")?.focus();
  }, []);
  const name = typedName ?? suggestedStandardName(metric, answers);
  const result = buildStandardMetric(metric, { answers, unit, name: typedName ?? undefined });
  const known = name.trim() ? (existingNamed?.(name) ?? null) : null;
  const focus = (selector: string) =>
    requestAnimationFrame(() => form.current?.querySelector<HTMLElement>(selector)?.focus());

  async function submit(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (pending) return;
    if (known && onUseExisting) return onUseExisting(known);
    if (!result.ok) {
      setProblems(result);
      const first = Object.keys(result.answers)[0];
      focus(first === undefined ? '[data-field="name"] input' : `[data-field="answer-${first}"] input`);
      return;
    }
    setPending(true);
    onPendingChange?.(true);
    setError("");
    try {
      const saved = await onSubmit(result.values);
      if ("error" in saved) {
        setError(saved.error);
        if (saved.fields?.name) {
          setProblems({ answers: {}, name: saved.fields.name });
          focus('[data-field="name"] input');
        }
      } else onSaved?.();
    } catch {
      setError("The metric couldn’t be saved. Your answers are still here. Try again.");
    } finally {
      setPending(false);
      onPendingChange?.(false);
    }
  }

  return (
    <form ref={form} className={styles.form} onSubmit={submit} noValidate aria-busy={pending || undefined}>
      <p className={styles.note}>{metric.line}</p>
      <div className={styles.questions}>
        {metric.questions.map((question, at) => (
          <div data-field={`answer-${at}`} key={question.label}>
            <Input
              label={question.label}
              placeholder={question.placeholder}
              description={question.hint}
              inputMode={question.days ? "numeric" : undefined}
              value={answers[at]}
              maxLength={question.days ? 3 : 70}
              onChange={(event) => {
                const value = event.target.value;
                setAnswers((list) => list.map((answer, index) => (index === at ? value : answer)));
                setProblems((list) => ({ ...list, answers: { ...list.answers, [at]: "" } }));
              }}
              readOnly={pending}
              required
              error={problems.answers[at] || undefined}
              autoComplete="off"
              spellCheck={false}
              data-1p-ignore
            />
          </div>
        ))}
        {metric.unit === "time" && (
          <SegmentedControl
            label="Measure in"
            options={TIME_UNITS}
            value={unit}
            onValueChange={(next) => setUnit(next === "seconds" ? "seconds" : "minutes")}
          />
        )}
      </div>
      <div data-field="name">
        <Input
          label="Name"
          description={typedName === null ? "Suggested from your answer. You can change it." : undefined}
          value={name}
          maxLength={120}
          onChange={(event) => {
            setTypedName(event.target.value);
            setProblems((list) => ({ ...list, name: undefined }));
          }}
          readOnly={pending}
          required
          error={problems.name}
          autoComplete="off"
          spellCheck={false}
          data-1p-ignore
        />
      </div>
      <NameOutcome known={known} howCounted={standardCountingLine(metric, answers, unit)} />
      <NumbersLaterNote />
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <MetricFormActions
        pending={pending}
        submitLabel={known && onUseExisting ? "Use this metric" : "Add metric"}
        onBack={onBack}
        onCancel={onCancel}
      />
    </form>
  );
}
