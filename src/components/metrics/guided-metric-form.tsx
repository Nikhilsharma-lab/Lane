"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Input } from "@/components/arc/input/input";
import { Select } from "@/components/arc/select/select";
import { Button } from "@/components/arc/button/button";
import { RadioCards } from "@/components/arc/radio-cards/radio-cards";
import { metricUnitName, type MetricChoice, type MetricUnit } from "@/lib/metric-definition-rules";
import {
  blankGuide,
  buildMetricDefinition,
  chooseKind,
  defaultChoices,
  defaultsLine,
  kindsForUnit,
  type GuideField,
} from "./guided-metric";
import type { MetricDefinitionValues, MetricFormResult } from "./metric-definition-form";
import styles from "./metric-definition-form.module.css";

/** The answers that need words, per question (#495): at most two, and the name after them. */
const ANSWERS: Record<string, [GuideField, string, string][]> = {
  completion: [
    ["start", "Starts when", "Someone opens checkout"],
    ["end", "Finishes when", "They pay"],
  ],
  share: [
    ["whole", "The whole group", "Checkout attempts"],
    ["part", "The ones you’re counting", "Attempts with a payment error"],
  ],
  count: [["event", "Count one each time", "An order is placed"]],
  time: [
    ["start", "Starts when", "Someone opens checkout"],
    ["end", "Finishes when", "They pay"],
  ],
};

/**
 * Add metric on one page (#528, variant B of #495): four question cards, then only the answers that need words, the
 * defaults in one line behind "Change", the name, the "Your team will measure" preview and the note. Used by the metric
 * popup's Add view and by Settings → Metrics ("Add metric", and "Add how it's counted" with the metric's `unit`).
 */
export function GuidedMetricForm({
  initialName = "",
  unit,
  submitLabel = "Add metric",
  existingNamed,
  onUseExisting,
  onSubmit,
  onSaved,
  onCancel,
  onPendingChange,
}: {
  initialName?: string;
  /** A metric's unit already (#288, "Add how it's counted"): only the questions that measure in it are offered. */
  unit?: MetricUnit;
  submitLabel?: string;
  /** The active definition already called this, if any: it is offered ("Use this metric") in place of adding (#495). */
  existingNamed?: (name: string) => MetricChoice | null;
  onUseExisting?: (metric: MetricChoice) => void;
  onSubmit: (values: MetricDefinitionValues) => Promise<MetricFormResult>;
  onSaved?: () => void;
  onCancel: () => void;
  onPendingChange?: (pending: boolean) => void;
}) {
  const [values, setValues] = useState({ ...blankGuide, name: initialName });
  const [changing, setChanging] = useState(false);
  const [fields, setFields] = useState<Partial<Record<GuideField, string>>>({});
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches)
      form.current?.querySelector<HTMLElement>('[role="radio"][tabindex="0"]')?.focus();
  }, []);
  const result = buildMetricDefinition(values);
  const known = values.name.trim() ? (existingNamed?.(values.name) ?? null) : null;
  const set = (key: GuideField, value: string) => {
    setValues((v) => ({ ...v, [key]: value }));
    setFields((v) => ({ ...v, [key]: undefined }));
  };
  function focus(key: string) {
    requestAnimationFrame(() =>
      form.current
        ?.querySelector<HTMLElement>(
          `[data-field="${key}"] input, [data-field="${key}"] [role="combobox"], [data-field="${key}"] [tabindex="0"]`,
        )
        ?.focus(),
    );
  }
  const input = (key: GuideField, label: string, placeholder: string, description?: string) => (
    <div data-field={key} key={key}>
      <Input
        label={label}
        placeholder={placeholder}
        description={description}
        value={values[key]}
        maxLength={key === "name" ? 120 : 70}
        onChange={(e) => set(key, e.target.value)}
        readOnly={pending}
        required
        error={fields[key]}
        autoComplete="off"
        spellCheck={false}
        data-1p-ignore
      />
    </div>
  );
  async function submit(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (pending) return;
    if (known && onUseExisting) return onUseExisting(known);
    if (!result.ok) {
      // A default can't be missing, so a problem is always one of the answers on the page.
      setFields(result.fields);
      focus(Object.keys(result.fields)[0]);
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
          setFields({ name: saved.fields.name });
          focus("name");
        }
      } else onSaved?.();
    } catch {
      setError("The metric couldn’t be saved. Your answers are still here. Try again.");
    } finally {
      setPending(false);
      onPendingChange?.(false);
    }
  }
  const kind = values.kind;
  return (
    <form ref={form} className={styles.form} onSubmit={submit} noValidate aria-busy={pending || undefined}>
      <div data-field="kind">
        <RadioCards
          layout="list"
          aria-label="What do you want to find out?"
          aria-invalid={!!fields.kind || undefined}
          disabled={pending}
          options={kindsForUnit(unit)}
          value={kind || null}
          onValueChange={(next) => {
            setValues((v) => chooseKind(v, next, unit));
            setFields({});
          }}
        />
      </div>
      {fields.kind && (
        <p className={styles.error} role="alert">
          {fields.kind}
        </p>
      )}
      {kind && (
        <>
          <div className={styles.questions}>
            {ANSWERS[kind].map(([key, label, example]) => input(key, label, example))}
          </div>
          <div className={styles.defaults}>
            <span>{defaultsLine(values)}</span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-expanded={changing}
              disabled={pending}
              onClick={() => setChanging((open) => !open)}
            >
              {changing ? "Done" : "Change"}
            </Button>
          </div>
          {changing && (
            <div className={styles.questions}>
              {defaultChoices(kind, unit).map(({ key, label, options }) => (
                <div data-field={key} key={key}>
                  <Select
                    label={label}
                    options={options}
                    value={values[key]}
                    onValueChange={(v) => set(key, v)}
                    disabled={pending}
                  />
                </div>
              ))}
            </div>
          )}
          {input("name", "Name", "Checkout completion rate", "Say what it counts, like “Checkout completion rate”.")}
          {known ? (
            <div className={styles.known} role="status">
              <strong>Your team already measures this.</strong>
              <span>
                {known.name} · {metricUnitName(known.unit)}
              </span>
              {known.howCounted && <span>{known.howCounted}</span>}
            </div>
          ) : (
            result.ok && (
              <section className={styles.savedDefinition} aria-label="Definition preview">
                <strong>Your team will measure</strong>
                <p>{result.values.howCounted}</p>
              </section>
            )
          )}
          <p className={styles.note}>
            You don’t need any numbers yet. You’ll enter them on the Request. Lane doesn’t collect them for you.
          </p>
        </>
      )}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.actions}>
        <Button type="button" variant="secondary" disabled={pending} onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" loading={pending}>
          {known && onUseExisting ? "Use this metric" : submitLabel}
        </Button>
      </div>
    </form>
  );
}
