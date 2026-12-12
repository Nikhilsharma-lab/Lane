/**
 * The seven Standard metrics (#494, wording final in #495's table). Client-safe, beside the Metrics library's rules
 * (metric-definition-rules.ts). A Standard metric is not stored: answering its question or questions makes an ordinary
 * Metric definition, saved through the library's add-or-offer path, and nothing records which Standard metric it came
 * from. The metric popup lists them to Members and Admins (the server sends their keys with the popup's choices), and
 * Settings → Metrics lists them under "Standard metrics", each with its own Add. Saving sends the answers, not the
 * definition: the server builds the definition from them (`buildStandardMetric`), so a Member, who can't describe their
 * own metric (2026-12-12), can only save what a Standard metric's questions make.
 */
import { metricDefinitionProblems, tidyKey, tidyText, type MetricUnit } from "./metric-definition-rules";

export const STANDARD_METRIC_KEYS = [
  "task_completion",
  "time_on_task",
  "error_rate",
  "conversion",
  "feature_adoption",
  "csat",
  "retention",
] as const;
export type StandardMetricKey = (typeof STANDARD_METRIC_KEYS)[number];

/** The longest answer a Standard metric's question takes. */
export const STANDARD_ANSWER_MAX = 70;

/** What saving a Standard metric sends: which one, the answers in order, Time on task's unit, and a typed name. */
export type StandardMetricAnswers = {
  key: StandardMetricKey;
  answers: string[];
  unit?: MetricUnit;
  /** The name the person typed over the suggestion; left out, the suggested name is saved. */
  name?: string;
};

export type StandardQuestion = {
  label: string;
  placeholder: string;
  hint?: string;
  /** Retention rate's "After how many days?": a whole number of days. */
  days?: true;
};

export type StandardMetric = {
  key: StandardMetricKey;
  name: string;
  /** The one line under its name, in the popup and in Settings. */
  line: string;
  questions: StandardQuestion[];
  /** "time" offers seconds or minutes beside the question (Time on task); the rest have one unit. */
  unit: MetricUnit | "time";
  suggestedName: (answers: string[]) => string;
  countingLine: (answers: string[], unit: MetricUnit) => string;
};

/** "checkout" → "Checkout"; a word that is already mixed case ("iOS") stays as typed. */
const upperFirst = (text: string) => (/^[a-z](?![A-Z])/.test(text) ? text[0].toUpperCase() + text.slice(1) : text);
/** "Checkout" → "checkout" inside a sentence; "SSO login" stays as typed. */
const lowerFirst = (text: string) => (/^[A-Z](?![A-Z])/.test(text) ? text[0].toLowerCase() + text.slice(1) : text);

const task: StandardQuestion = {
  label: "Which task?",
  placeholder: "Checkout",
  hint: "Like checkout, or creating a project.",
};

export const STANDARD_METRICS: readonly StandardMetric[] = [
  {
    key: "task_completion",
    name: "Task completion rate",
    line: "How many people who start a task finish it.",
    questions: [task],
    unit: "percent",
    suggestedName: ([a]) => `${upperFirst(a)} task completion rate`,
    countingLine: ([a]) =>
      `Percentage of people who start ${lowerFirst(a)} and finish it, in the measurement period. Each person counts once.`,
  },
  {
    key: "time_on_task",
    name: "Time on task",
    line: "How long a task takes, start to finish.",
    questions: [task],
    unit: "time",
    suggestedName: ([a]) => `${upperFirst(a)} time on task`,
    countingLine: ([a], unit) =>
      `Median time from starting ${lowerFirst(a)} to finishing it, in ${unit}. Unfinished attempts don’t count.`,
  },
  {
    key: "error_rate",
    name: "Error rate",
    line: "How many attempts at a task hit an error.",
    questions: [task],
    unit: "percent",
    suggestedName: ([a]) => `${upperFirst(a)} error rate`,
    countingLine: ([a]) => `Percentage of ${lowerFirst(a)} attempts that show an error, in the measurement period.`,
  },
  {
    key: "conversion",
    name: "Conversion rate",
    line: "How many people who reach one step go on to the next.",
    questions: [
      { label: "First step", placeholder: "Visit" },
      { label: "Step you want them to reach", placeholder: "Sign-up" },
    ],
    unit: "percent",
    suggestedName: ([a, b]) => `${upperFirst(a)} to ${lowerFirst(b)} conversion rate`,
    countingLine: ([a, b]) =>
      `Percentage of people at “${a}” who reach “${b}”, in the measurement period. Each person counts once.`,
  },
  {
    key: "feature_adoption",
    name: "Feature adoption rate",
    line: "How many active people use a feature.",
    questions: [{ label: "Which feature?", placeholder: "Saved views" }],
    unit: "percent",
    suggestedName: ([a]) => `${upperFirst(a)} adoption rate`,
    countingLine: ([a]) => `Percentage of active people who use ${a} at least once in the measurement period.`,
  },
  {
    key: "csat",
    name: "CSAT",
    line: "How many people answer 4 or 5 to “How satisfied are you?”",
    questions: [
      {
        label: "Which survey?",
        placeholder: "Support chat",
        hint: "Where people are asked, like after a support chat.",
      },
    ],
    unit: "percent",
    suggestedName: ([a]) => `${upperFirst(a)} CSAT`,
    countingLine: ([a]) =>
      `Percentage of answers to the ${lowerFirst(a)} survey that are 4 or 5 out of 5, in the measurement period.`,
  },
  {
    key: "retention",
    name: "Retention rate",
    line: "How many new people come back after a set number of days.",
    questions: [{ label: "After how many days?", placeholder: "30", days: true }],
    unit: "percent",
    suggestedName: ([days]) => `${days}-day retention rate`,
    countingLine: ([days]) =>
      `Of the people who first use the product in a period, the percentage who use it again ${days} ${days === "1" ? "day" : "days"} later.`,
  },
];

export function standardMetric(key: StandardMetricKey): StandardMetric {
  return STANDARD_METRICS.find((metric) => metric.key === key)!;
}

/** The Standard metrics with these keys, in the list's order. */
export function standardMetricsOf(keys: readonly StandardMetricKey[]): StandardMetric[] {
  return STANDARD_METRICS.filter((metric) => keys.includes(metric.key));
}

/** The Standard metrics the popup lists for what's typed: the typed text in the name or the line, ignoring case. */
export function standardMetricsMatching(metrics: readonly StandardMetric[], query: string): StandardMetric[] {
  const wanted = tidyKey(query);
  return metrics.filter((metric) => tidyKey(metric.name).includes(wanted) || tidyKey(metric.line).includes(wanted));
}

/** Whether a Standard metric measures time, in seconds or minutes as the person chooses (Time on task). */
export const isTimeMetric = (metric: StandardMetric) => metric.unit === "time";

/**
 * The unit a Standard metric saves in: its one unit, or Time on task's `chosen` seconds or minutes. It starts in
 * minutes, as #495's example.
 */
export function standardUnit(metric: StandardMetric, chosen?: MetricUnit): MetricUnit {
  if (metric.unit !== "time") return metric.unit;
  return chosen === "seconds" ? "seconds" : "minutes";
}

const ANSWER_MISSING = "Answer this to add the metric.";
const DAYS = "Enter a number of days, such as 30.";
const SHORTEN = "Shorten the name or answers so the definition fits.";

/** The answers as they'll be saved, or what's wrong with each (by position). */
function readAnswers(metric: StandardMetric, answers: readonly string[]) {
  const problems: Record<number, string> = {};
  const clean = metric.questions.map((question, at) => {
    const answer = tidyText(answers[at] ?? "");
    if (!answer) problems[at] = ANSWER_MISSING;
    else if (question.days) {
      if (!/^\d{1,3}$/.test(answer) || Number(answer) < 1) problems[at] = DAYS;
      else return String(Number(answer));
    }
    return answer;
  });
  return { clean, problems };
}

/** The name Lane suggests for these answers, or "" until every question is answered. */
export function suggestedStandardName(metric: StandardMetric, answers: readonly string[]): string {
  const { clean, problems } = readAnswers(metric, answers);
  return Object.keys(problems).length ? "" : metric.suggestedName(clean);
}

export type StandardMetricResult =
  | { ok: true; values: { name: string; unit: MetricUnit; link: string; howCounted: string } }
  | { ok: false; answers: Record<number, string>; name?: string };

/**
 * An ordinary Metric definition from a Standard metric's answers: the suggested name unless the person typed one, the
 * unit (Time on task's seconds or minutes), and the counting line with the answers in it.
 */
export function buildStandardMetric(
  metric: StandardMetric,
  input: { answers: readonly string[]; unit?: MetricUnit; name?: string },
): StandardMetricResult {
  const { clean, problems } = readAnswers(metric, input.answers);
  const unit = standardUnit(metric, input.unit);
  const answered = !Object.keys(problems).length;
  const name = tidyText(input.name ?? (answered ? metric.suggestedName(clean) : ""));
  const values = { name, unit, link: "", howCounted: answered ? metric.countingLine(clean, unit) : "" };
  const found = metricDefinitionProblems(values);
  // Until every question is answered, a suggested name has nothing to be wrong about.
  const named = answered || input.name !== undefined ? (found.name ?? (found.howCounted && SHORTEN)) : undefined;
  if (!answered || named) return { ok: false, answers: problems, ...(named ? { name: named } : {}) };
  return { ok: true, values };
}

/** The counting line Lane will save for these answers, shown before saving; null until every question is answered. */
export function standardCountingLine(metric: StandardMetric, answers: readonly string[], unit: MetricUnit) {
  const { clean, problems } = readAnswers(metric, answers);
  return Object.keys(problems).length ? null : metric.countingLine(clean, standardUnit(metric, unit));
}
