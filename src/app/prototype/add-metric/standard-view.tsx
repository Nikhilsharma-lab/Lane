"use client";
// PROTOTYPE (#495), throwaway: picking a Standard metric (#494). One question (two for Conversion rate), a suggested
// name that follows the answer until the person edits it, the counting line filled in, then save.

import { useState, type FormEvent } from "react";
import { Input } from "@/components/arc/input/input";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import { activeMetricNamed } from "@/components/requests/measurement-metric-picker";
import type { MetricLibrary } from "@/components/requests/use-metric-library";
import type { MetricChoice, MetricUnit } from "@/lib/metric-definition-rules";
import form from "@/components/metrics/metric-definition-form.module.css";
import { Actions, LATER_NOTE, NameField, Preview, useSave, type AddProps } from "./shared";
import type { Standard } from "./standards";

export function StandardView({
  standard,
  library,
  host,
  onPicked,
  onBack,
  onCancel,
}: {
  standard: Standard;
  library: MetricLibrary;
  host: AddProps["host"];
  onPicked: (metric: MetricChoice) => void;
  onBack: () => void;
  onCancel: () => void;
}) {
  const [answers, setAnswers] = useState(standard.questions.map(() => ""));
  const [unit, setUnit] = useState<MetricUnit>(standard.unit === "time" ? "minutes" : standard.unit);
  const [typedName, setTypedName] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { save, pending } = useSave(library, onPicked);
  const answered = answers.every((answer) => answer.trim());
  const clean = answers.map((answer) => answer.trim().replace(/\s+/g, " "));
  const name = typedName ?? (answered ? standard.suggest(clean) : "");
  const howCounted = answered ? standard.howCounted(clean, unit) : null;

  function submit(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    const next: Record<string, string> = {};
    standard.questions.forEach((question, index) => {
      if (!clean[index]) next[index] = "Answer this to fill in how it’s counted.";
      else if (question.numeric && !/^\d{1,3}$/.test(clean[index])) next[index] = "Enter a number of days, such as 30.";
    });
    if (!name.trim()) next.name = "Give this metric a name.";
    setErrors(next);
    if (Object.keys(next).length) return;
    save(howCounted ? { name: name.trim(), unit, link: "", howCounted } : null, name);
  }

  return (
    <form className={form.form} onSubmit={submit} noValidate>
      <p className={form.note}>{standard.blurb}</p>
      <div className={form.questions}>
        {standard.questions.map((question, index) => (
          <Input
            key={question.label}
            label={question.label}
            description={question.description}
            placeholder={question.placeholder}
            inputMode={question.numeric ? "numeric" : undefined}
            value={answers[index]}
            autoFocus={index === 0}
            error={errors[index]}
            onChange={(event) => {
              setAnswers((list) => list.map((value, at) => (at === index ? event.target.value : value)));
              setErrors((list) => ({ ...list, [index]: "" }));
            }}
            autoComplete="off"
            data-1p-ignore
          />
        ))}
        {standard.unit === "time" && (
          <SegmentedControl
            label="Measure in"
            options={[
              { value: "seconds", label: "Seconds" },
              { value: "minutes", label: "Minutes" },
            ]}
            value={unit}
            onValueChange={(value) => setUnit(value as MetricUnit)}
          />
        )}
      </div>
      <NameField
        value={name}
        onChange={setTypedName}
        library={library}
        error={errors.name}
        description={
          typedName === null
            ? "Suggested from your answer. Name the one thing it counts."
            : "Name the one thing it counts."
        }
      />
      <Preview howCounted={howCounted} />
      <p className={form.note}>{LATER_NOTE}</p>
      <Actions
        host={host}
        pending={pending}
        usesExisting={!!activeMetricNamed(library.metrics, name)}
        onBack={onBack}
        onCancel={onCancel}
      />
    </form>
  );
}
