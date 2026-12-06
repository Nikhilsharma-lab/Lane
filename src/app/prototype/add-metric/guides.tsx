"use client";
// PROTOTYPE (#495), throwaway: three shapes for "Add metric", beside today's two-step guide (A).
//   B  One page: the four questions as cards, then only the answers that need words; the rest have defaults.
//   C  Fill in the sentence: the definition is a sentence with blanks.
//   D  Start from a Standard metric: Add opens on the seven Standard metrics; "Something else" opens B.
// All three save the same Metric definition today's guide does (buildMetricDefinition), so only the asking differs.

import { useState, type FormEvent, type ReactNode } from "react";
import { ArrowRight, ChevronRight } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { RadioCards } from "@/components/arc/radio-cards/radio-cards";
import { Select } from "@/components/arc/select/select";
import { Input } from "@/components/arc/input/input";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import {
  blankGuide,
  buildMetricDefinition,
  type GuideField,
  type MetricGuide,
} from "@/components/metrics/guided-metric";
import { activeMetricNamed } from "@/components/requests/measurement-metric-picker";
import form from "@/components/metrics/metric-definition-form.module.css";
import { Actions, LATER_NOTE, NameField, Preview, useSave, type AddProps } from "./shared";
import { StandardView } from "./standard-view";
import { STANDARDS, type Standard } from "./standards";
import s from "./add-metric.module.css";
import { useHiddenStandards } from "../standard-metrics/hidden";

type Kind = "completion" | "share" | "count" | "time";
const DEFAULTS: Record<Kind, Partial<MetricGuide>> = {
  completion: { basis: "people", window: "7 days" },
  share: { basis: "attempts" },
  count: { basis: "occurrences" },
  time: { summary: "Median", unit: "minutes" },
};
const to = (
  <ArrowRight data-icon-size="sm" aria-label="becomes" className={s.inlineIcon} style={{ display: "inline-block" }} />
);
/** The step-1 examples without typed arrows: in words, or (?examples=icon) with Lucide's ArrowRight at Arc's sm size. */
const KINDS: Record<Kind, { label: string; words: string; icon: ReactNode }> = {
  completion: {
    label: "How many finish?",
    words: "60 of 100 people who open checkout go on to pay. That’s 60%.",
    icon: <span className={s.example}>60 of 100 people finish checkout {to} 60% completion</span>,
  },
  share: {
    label: "What share of a group?",
    words: "10 of 100 checkout attempts show an error. That’s 10%.",
    icon: <span className={s.example}>10 of 100 checkout attempts have an error {to} 10% with errors</span>,
  },
  count: {
    label: "How many times?",
    words: "60 orders are placed in a week.",
    icon: <span className={s.example}>60 orders are placed {to} 60 orders</span>,
  },
  time: {
    label: "How long?",
    words: "Checkout takes 2 minutes, from opening it to paying.",
    icon: <span className={s.example}>A checkout takes 2 minutes {to} time in minutes</span>,
  },
};
const BASIS = [
  { value: "people", label: "People" },
  { value: "attempts", label: "Attempts" },
  { value: "sessions", label: "Visits" },
];
const WINDOWS = ["1 hour", "24 hours", "7 days", "30 days"].map((value) => ({ value, label: value }));
const SUMMARY = [
  { value: "Median", label: "Median (the middle one)" },
  { value: "Mean", label: "Average" },
];
const UNITS = [
  { value: "seconds", label: "Seconds" },
  { value: "minutes", label: "Minutes" },
];
const OCCURRENCES = [
  { value: "occurrences", label: "Every time" },
  { value: "people", label: "Once per person" },
];
const ONE: Record<string, string> = { people: "person", attempts: "attempt", sessions: "visit", responses: "response" };
/** The counting line in plain words (#495); production's lines come from buildMetricDefinition. */
function plainHowCounted(v: MetricGuide) {
  const each = `Each ${ONE[v.basis] ?? "one"} counts once.`;
  if (v.kind === "completion")
    return `Percentage of ${basisWord(v.basis)} who go from “${v.start}” to “${v.end}” within ${v.window}. ${each}`;
  if (v.kind === "share") return `Percentage of “${v.whole}” that are “${v.part}”. ${each}`;
  if (v.kind === "count")
    return v.basis === "people"
      ? `Number of people for whom “${v.event}” happens. Each person counts once.`
      : `Number of times “${v.event}” happens, repeats included.`;
  return `${v.summary === "Median" ? "Median" : "Average"} time from “${v.start}” to “${v.end}”, in ${v.unit}. Unfinished attempts don’t count.`;
}
const basisWord = (basis: string) => (basis === "sessions" ? "visits" : basis);

/** The guide's answers, saving and errors, whichever way they're asked. */
function useGuide({ initialName, library, onPicked }: AddProps, kind?: Kind) {
  const [values, setValues] = useState<MetricGuide>({
    ...blankGuide,
    name: initialName,
    ...(kind ? { kind, ...DEFAULTS[kind] } : {}),
  });
  const [fields, setFields] = useState<Partial<Record<GuideField, string>>>({});
  const { save, pending } = useSave(library, onPicked);
  const result = buildMetricDefinition(values);
  const set = (key: GuideField, value: string) => {
    setValues((v) => ({ ...v, [key]: value }));
    setFields((v) => ({ ...v, [key]: undefined }));
  };
  const choose = (kind: Kind) => {
    setValues((v) => ({ ...blankGuide, name: v.name, start: v.start, end: v.end, kind, ...DEFAULTS[kind] }));
    setFields({});
  };
  function submit(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (activeMetricNamed(library.metrics, values.name)) return save(null, values.name);
    if (!result.ok) return setFields(result.fields);
    save({ ...result.values, howCounted: plainHowCounted(values) }, values.name);
  }
  const usesExisting = !!activeMetricNamed(library.metrics, values.name);
  return {
    values,
    fields,
    set,
    choose,
    submit,
    pending,
    usesExisting,
    howCounted: result.ok ? plainHowCounted(values) : null,
  };
}

export function OnePageGuide(props: AddProps & { icons?: boolean; onBack?: () => void }) {
  const g = useGuide(props);
  const [changing, setChanging] = useState(false);
  const { values: v, fields, set } = g;
  const kind = v.kind as Kind | "";
  const text = (key: GuideField, label: string, placeholder: string) => (
    <Input
      label={label}
      placeholder={placeholder}
      value={v[key]}
      maxLength={70}
      error={fields[key]}
      onChange={(event) => set(key, event.target.value)}
      autoComplete="off"
      data-1p-ignore
    />
  );
  const counting =
    kind === "completion"
      ? `Counting each ${ONE[v.basis]} once, if they finish within ${v.window}.`
      : kind === "share"
        ? `Counting each ${ONE[v.basis]} once.`
        : kind === "count"
          ? v.basis === "people"
            ? "Counting each person once."
            : "Counting every time it happens."
          : kind === "time"
            ? `Using the ${v.summary === "Median" ? "median" : "average"} time, in ${v.unit}.`
            : "";
  return (
    <form className={form.form} onSubmit={g.submit} noValidate>
      <RadioCards
        layout="list"
        aria-label="What do you want to find out?"
        options={(Object.keys(KINDS) as Kind[]).map((key) => ({
          value: key,
          label: KINDS[key].label,
          description: props.icons ? KINDS[key].icon : KINDS[key].words,
        }))}
        value={kind}
        onValueChange={(value) => g.choose(value as Kind)}
      />
      {fields.kind && <p className={form.error}>{fields.kind}</p>}
      {kind && (
        <>
          {(kind === "completion" || kind === "time") && (
            <div className={form.questions}>
              {text("start", "Starts when", "Someone opens checkout")}
              {text("end", "Finishes when", "They pay")}
            </div>
          )}
          {kind === "share" && (
            <div className={form.questions}>
              {text("whole", "The whole group", "Checkout attempts")}
              {text("part", "The ones you’re counting", "Attempts with a payment error")}
            </div>
          )}
          {kind === "count" && text("event", "Count one each time", "An order is placed")}
          <div className={s.counting}>
            <span>{counting}</span>
            <button type="button" className={s.linkButton} onClick={() => setChanging((open) => !open)}>
              {changing ? "Done" : "Change"}
            </button>
          </div>
          {changing && (
            <div className={form.questions}>
              {kind !== "time" && (
                <Select
                  label={kind === "count" ? "Count" : "Count each one once"}
                  options={kind === "count" ? OCCURRENCES : BASIS}
                  value={v.basis}
                  onValueChange={(value) => set("basis", value)}
                />
              )}
              {kind === "completion" && (
                <Select
                  label="Finish within"
                  options={WINDOWS}
                  value={v.window}
                  onValueChange={(value) => set("window", value)}
                />
              )}
              {kind === "time" && (
                <>
                  <Select
                    label="Typical time"
                    options={SUMMARY}
                    value={v.summary}
                    onValueChange={(value) => set("summary", value)}
                  />
                  <Select label="In" options={UNITS} value={v.unit} onValueChange={(value) => set("unit", value)} />
                </>
              )}
            </div>
          )}
          <NameField
            value={v.name}
            onChange={(value) => set("name", value)}
            library={props.library}
            error={fields.name}
            description="Say what it counts, like “Checkout completion rate”."
          />
          <Preview howCounted={g.howCounted} />
          <p className={form.note}>{LATER_NOTE}</p>
        </>
      )}
      <Actions pending={g.pending} usesExisting={g.usesExisting} onBack={props.onBack} onCancel={props.onCancel} />
    </form>
  );
}

function Blank({
  label,
  placeholder,
  value,
  error,
  onChange,
}: {
  label: string;
  placeholder: string;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  return (
    <input
      aria-label={label}
      aria-invalid={error ? true : undefined}
      placeholder={placeholder}
      value={value}
      maxLength={70}
      className={s.blank}
      style={{ width: `${Math.max(placeholder.length, value.length) + 2}ch` }}
      onChange={(event) => onChange(event.target.value)}
      autoComplete="off"
      data-1p-ignore
    />
  );
}

function Pick({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <select aria-label={label} className={s.blank} value={value} onChange={(event) => onChange(event.target.value)}>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

export function SentenceGuide(props: AddProps) {
  const g = useGuide(props, "completion");
  const { values: v, fields, set } = g;
  const kind = v.kind as Kind;
  const blank = (key: GuideField, label: string, placeholder: string) => (
    <Blank label={label} placeholder={placeholder} value={v[key]} error={fields[key]} onChange={(x) => set(key, x)} />
  );
  const lower = (options: { value: string; label: string }[]) =>
    options.map((o) => ({ value: o.value, label: basisWord(o.value) }));
  const missing = Object.entries(fields).filter(([key, message]) => key !== "name" && message);
  return (
    <form className={form.form} onSubmit={g.submit} noValidate>
      <SegmentedControl
        label="What do you want to find out?"
        options={[
          { value: "completion", label: "How many finish" },
          { value: "share", label: "How many of all" },
          { value: "count", label: "How many in total" },
          { value: "time", label: "How long" },
        ]}
        value={kind}
        onValueChange={(value) => g.choose(value as Kind)}
      />
      <p className={s.sentence}>
        {kind === "completion" && (
          <>
            Of the <Pick label="Count" value={v.basis} options={lower(BASIS)} onChange={(x) => set("basis", x)} /> that{" "}
            {blank("start", "What marks the start", "open checkout")}, how many{" "}
            {blank("end", "What marks the finish", "pay")} within{" "}
            <Pick label="Finish within" value={v.window} options={WINDOWS} onChange={(x) => set("window", x)} />?
          </>
        )}
        {kind === "share" && (
          <>
            Of all {blank("whole", "Out of what", "checkout attempts")}, how many{" "}
            {blank("part", "Which ones count", "show a payment error")}? Count each{" "}
            <Pick label="Count" value={v.basis} options={lower(BASIS)} onChange={(x) => set("basis", x)} /> once.
          </>
        )}
        {kind === "count" && (
          <>
            How many times does {blank("event", "What adds one to the count", "an order get placed")}? Count{" "}
            <Pick
              label="If one person does it twice"
              value={v.basis}
              options={OCCURRENCES}
              onChange={(x) => set("basis", x)}
            />
            .
          </>
        )}
        {kind === "time" && (
          <>
            How long from {blank("start", "What marks the start", "opening checkout")} to{" "}
            {blank("end", "What marks the finish", "paying")}? Use the{" "}
            <Pick label="Typical time" value={v.summary} options={SUMMARY} onChange={(x) => set("summary", x)} /> in{" "}
            <Pick label="Measure in" value={v.unit} options={UNITS} onChange={(x) => set("unit", x)} />.
          </>
        )}
      </p>
      {missing.length > 0 && <p className={form.error}>Fill in the blanks in the sentence.</p>}
      <NameField
        value={v.name}
        onChange={(value) => set("name", value)}
        library={props.library}
        error={fields.name}
        description="Say what it counts, like “Checkout completion rate”."
      />
      <Preview howCounted={g.howCounted} />
      <p className={form.note}>{LATER_NOTE}</p>
      <Actions pending={g.pending} usesExisting={g.usesExisting} onCancel={props.onCancel} />
    </form>
  );
}

export function StartFromStandard(props: AddProps & { icons?: boolean; onView?: (title: string | null) => void }) {
  const [view, setView] = useState<Standard | "own" | null>(null);
  const { off, addList } = useHiddenStandards();
  const shown = addList === "hide" ? STANDARDS.filter((standard) => !off.has(standard.key)) : STANDARDS;
  const go = (next: Standard | "own" | null) => {
    setView(next);
    props.onView?.(next === null ? null : next === "own" ? "Add a metric" : next.name);
  };
  if (view === "own") return <OnePageGuide {...props} onBack={() => go(null)} />;
  if (view)
    return (
      <StandardView
        standard={view}
        library={props.library}
        host={props.host}
        onPicked={props.onPicked}
        onBack={() => go(null)}
        onCancel={props.onCancel}
      />
    );
  return (
    <div className={form.form}>
      <p className={form.note}>
        {props.initialName ? `Adding “${props.initialName}”. ` : ""}
        Pick the closest standard metric, or describe your own.
      </p>
      <ul className={s.starts}>
        {shown.map((standard) => (
          <li key={standard.key}>
            <button type="button" className={s.start} onClick={() => go(standard)}>
              <span className={s.startMain}>
                <span className={s.startName}>{standard.name}</span>
                <span className={s.startBlurb}>{standard.blurb}</span>
              </span>
              <ChevronRight data-icon-size="sm" aria-hidden="true" />
            </button>
          </li>
        ))}
        <li>
          <button type="button" className={s.start} onClick={() => go("own")}>
            <span className={s.startMain}>
              <span className={s.startName}>Describe your own</span>
              <span className={s.startBlurb}>A few questions about what to count.</span>
            </span>
            <ChevronRight data-icon-size="sm" aria-hidden="true" />
          </button>
        </li>
      </ul>
      <div className={form.actions}>
        <Button type="button" variant="secondary" onClick={props.onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
