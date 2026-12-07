import { metricDefinitionProblems } from "@/lib/metric-definition-rules";

/** The four questions of the one-page Add (#528, final copy in #495), each with an everyday example in words. */
export const guideKinds = [
  {
    value: "completion",
    label: "How many finish?",
    description: "60 of 100 people who open checkout go on to pay. That’s 60%.",
  },
  {
    value: "share",
    label: "What share of a group?",
    description: "10 of 100 checkout attempts show an error. That’s 10%.",
  },
  { value: "count", label: "How many times?", description: "60 orders are placed in a week." },
  { value: "time", label: "How long?", description: "Checkout takes 2 minutes, from opening it to paying." },
];
/** The units each kind of question measures in, so a metric with a unit already is asked only what fits it. */
const KIND_UNITS: Record<string, readonly string[]> = {
  completion: ["percent"],
  share: ["percent"],
  count: ["count"],
  time: ["seconds", "minutes"],
};
export const kindsForUnit = (unit?: string) =>
  unit ? guideKinds.filter((kind) => KIND_UNITS[kind.value].includes(unit)) : guideKinds;
export const blankGuide = {
  kind: "",
  name: "",
  start: "",
  end: "",
  basis: "",
  window: "",
  part: "",
  whole: "",
  event: "",
  summary: "",
  unit: "",
};
export type MetricGuide = typeof blankGuide;
export type GuideField = keyof MetricGuide;
/** Who or what each counting line counts once (#495). */
const ONE: Record<string, string> = { people: "person", attempts: "attempt", visits: "visit", responses: "response" };

/** What each question starts with, so only the answers that need words are asked (#495). */
const DEFAULTS: Record<string, Partial<MetricGuide>> = {
  completion: { basis: "people", window: "7 days" },
  share: { basis: "attempts" },
  count: { basis: "occurrences" },
  time: { summary: "Median", unit: "minutes" },
};

/** Choosing a question: its defaults, keeping the name and the start and finish (#528). A timed metric keeps its unit. */
export function chooseKind(values: MetricGuide, kind: string, unit?: string): MetricGuide {
  const timed = unit === "seconds" || unit === "minutes" ? { unit } : {};
  return { ...blankGuide, name: values.name, start: values.start, end: values.end, kind, ...DEFAULTS[kind], ...timed };
}

/** The defaults in one line, beside "Change" (#495). */
export function defaultsLine(v: MetricGuide) {
  if (v.kind === "completion") return `Counting each ${ONE[v.basis]} once, if they finish within ${v.window}.`;
  if (v.kind === "share") return `Counting each ${ONE[v.basis]} once.`;
  if (v.kind === "count")
    return v.basis === "people" ? "Counting each person once." : "Counting every time it happens.";
  if (v.kind === "time") return `Using the ${v.summary === "Median" ? "median" : "average"} time, in ${v.unit}.`;
  return "";
}

const option = (value: string, label = value) => ({ value, label });
const BASIS = [option("people", "People"), option("attempts", "Attempts"), option("visits", "Visits")];

/** The selects "Change" shows: one for each default a question has (#495). */
export function defaultChoices(kind: string, unit?: string) {
  const count = { key: "basis" as const, label: "Count" };
  if (kind === "completion")
    return [
      { ...count, options: BASIS },
      {
        key: "window" as const,
        label: "Finish within",
        options: ["1 hour", "24 hours", "7 days", "30 days"].map((w) => option(w)),
      },
    ];
  if (kind === "share") return [{ ...count, options: BASIS }];
  if (kind === "count")
    return [{ ...count, options: [option("occurrences", "Every time"), option("people", "Once per person")] }];
  if (kind === "time")
    return [
      {
        key: "summary" as const,
        label: "Typical time",
        options: [option("Median", "Median (the middle one)"), option("Average")],
      },
      {
        key: "unit" as const,
        label: "In",
        options: [option("seconds", "Seconds"), option("minutes", "Minutes")].filter((o) => !unit || o.value === unit),
      },
    ];
  return [];
}

export function buildMetricDefinition(input: MetricGuide) {
  const v = Object.fromEntries(Object.entries(input).map(([key, value]) => [key, value.trim()])) as MetricGuide;
  const fields: Partial<Record<GuideField, string>> = {};
  if (!guideKinds.some((kind) => kind.value === v.kind)) fields.kind = "Choose what you want to measure.";
  const required: GuideField[] =
    v.kind === "completion"
      ? ["name", "start", "end", "basis", "window"]
      : v.kind === "share"
        ? ["name", "part", "whole", "basis"]
        : v.kind === "count"
          ? ["name", "event", "basis"]
          : v.kind === "time"
            ? ["name", "start", "end", "summary", "unit"]
            : ["kind"];
  const messages: Record<GuideField, string> = {
    kind: "Choose what you want to measure.",
    name: "Give this metric a specific name.",
    start: "Say when it starts.",
    end: "Say when it finishes.",
    basis: "Choose what to count.",
    window: "Choose how long they have to finish.",
    part: "Say which ones you’re counting.",
    whole: "Say what the whole group is.",
    event: "Say what to count.",
    summary: "Choose median or average.",
    unit: "Choose seconds or minutes.",
  };
  for (const key of required) if (!v[key]) fields[key] = messages[key];
  if (v.start && v.start.toLowerCase() === v.end.toLowerCase())
    fields.end = "The finish must be different from the start.";
  if (v.part && v.part.toLowerCase() === v.whole.toLowerCase()) fields.part = "Describe a part of the whole group.";
  if (Object.keys(fields).length) return { ok: false as const, fields };
  const unit = v.kind === "count" ? "count" : v.kind === "time" ? v.unit : "percent";
  const one = ONE[v.basis] ?? "one";
  const howCounted =
    v.kind === "completion"
      ? `Percentage of ${v.basis} who go from “${v.start}” to “${v.end}” within ${v.window}. Each ${one} counts once.`
      : v.kind === "share"
        ? `Percentage of “${v.whole}” that are “${v.part}”. Each ${one} counts once.`
        : v.kind === "count"
          ? v.basis === "people"
            ? `Number of people for whom “${v.event}” happens. Each person counts once.`
            : `Number of times “${v.event}” happens, repeats included.`
          : `${v.summary} time from “${v.start}” to “${v.end}”, in ${unit}. Unfinished attempts don’t count.`;
  const values = { name: v.name, unit, link: "", howCounted };
  if (Object.keys(metricDefinitionProblems(values)).length)
    return { ok: false as const, fields: { name: "Shorten the name or answers so the definition fits." } };
  return { ok: true as const, values };
}
