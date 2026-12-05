// PROTOTYPE (#495), throwaway: the seven Standard metrics decided in #494, with the wording this ticket finalises.
// Picking one asks one question (two for Conversion rate), suggests a name the person can edit, and saves an
// ordinary Metric definition with the standard counting line filled in. Nothing here is stored as "standard".

import type { MetricUnit } from "@/lib/metric-definition-rules";

export type StandardQuestion = { label: string; placeholder: string; description?: string; numeric?: boolean };
export type Standard = {
  key: string;
  name: string;
  /** One line in the popup's list: what it measures, in everyday words. */
  blurb: string;
  questions: StandardQuestion[];
  /** "time" asks seconds or minutes beside the question; everything else has a fixed unit. */
  unit: MetricUnit | "time";
  suggest: (answers: string[]) => string;
  howCounted: (answers: string[], unit: MetricUnit) => string;
};

const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const low = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
const task: StandardQuestion = {
  label: "Which task?",
  placeholder: "Checkout",
  description: "One task, such as checkout or creating a project.",
};

export const STANDARDS: Standard[] = [
  {
    key: "task-completion",
    name: "Task completion rate",
    blurb: "Of the people who start a task, how many finish it.",
    questions: [task],
    unit: "percent",
    suggest: ([a]) => `${cap(a)} task completion rate`,
    howCounted: ([a]) =>
      `Percentage of people who start ${low(a)} and finish it, within the measurement period. Count each person once.`,
  },
  {
    key: "time-on-task",
    name: "Time on task",
    blurb: "How long a task takes, from start to finish.",
    questions: [task],
    unit: "time",
    suggest: ([a]) => `${cap(a)} time on task`,
    howCounted: ([a], unit) =>
      `Median time from starting ${low(a)} to finishing it, in ${unit}. Count finished attempts only.`,
  },
  {
    key: "error-rate",
    name: "Error rate",
    blurb: "Of the attempts at a task, how many show an error.",
    questions: [task],
    unit: "percent",
    suggest: ([a]) => `${cap(a)} error rate`,
    howCounted: ([a]) =>
      `Percentage of ${low(a)} attempts that show an error, out of all ${low(a)} attempts in the measurement period.`,
  },
  {
    key: "conversion",
    name: "Conversion rate",
    blurb: "Of the people who do one thing, how many go on to do another.",
    questions: [
      { label: "From what?", placeholder: "Visit", description: "What everyone counted has done first." },
      { label: "To what?", placeholder: "Sign-up", description: "What you hope they go on to do." },
    ],
    unit: "percent",
    suggest: ([a, b]) => `${cap(a)} to ${low(b)} conversion rate`,
    howCounted: ([a, b]) =>
      `Percentage of people with a ${low(a)} who go on to a ${low(b)}, within the measurement period. Count each person once.`,
  },
  {
    key: "adoption",
    name: "Feature adoption rate",
    blurb: "Of the people active in the product, how many use a feature.",
    questions: [{ label: "Which feature?", placeholder: "Saved views" }],
    unit: "percent",
    suggest: ([a]) => `${cap(a)} adoption rate`,
    howCounted: ([a]) =>
      `Percentage of active people who use ${a} at least once in the measurement period, out of all active people.`,
  },
  {
    key: "csat",
    name: "CSAT",
    blurb: "Of the answers to “How satisfied are you?”, how many are 4 or 5.",
    questions: [
      {
        label: "Which survey or moment?",
        placeholder: "Support chat",
        description: "Where people are asked, such as after a support chat.",
      },
    ],
    unit: "percent",
    suggest: ([a]) => `${cap(a)} CSAT`,
    howCounted: ([a]) =>
      `Percentage of answers of 4 or 5 to “How satisfied are you?” (1 to 5) after ${low(a)}, out of all answers in the measurement period.`,
  },
  {
    key: "retention",
    name: "Retention rate",
    blurb: "Of the people new to the product, how many are back after a set number of days.",
    questions: [{ label: "After how many days?", placeholder: "30", numeric: true }],
    unit: "percent",
    suggest: ([a]) => `${a}-day retention rate`,
    howCounted: ([a]) =>
      `Percentage of people who use the product again on day ${a} after their first use, out of everyone who first used it in the same period.`,
  },
];

export const standardsMatching = (query: string) => {
  const wanted = query.trim().toLowerCase();
  return wanted
    ? STANDARDS.filter((s) => s.name.toLowerCase().includes(wanted) || s.blurb.toLowerCase().includes(wanted))
    : STANDARDS;
};
