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
  description: "Like checkout, or creating a project.",
};

export const STANDARDS: Standard[] = [
  {
    key: "task-completion",
    name: "Task completion rate",
    blurb: "How many people who start a task finish it.",
    questions: [task],
    unit: "percent",
    suggest: ([a]) => `${cap(a)} task completion rate`,
    howCounted: ([a]) =>
      `Percentage of people who start ${low(a)} and finish it, in the measurement period. Each person counts once.`,
  },
  {
    key: "time-on-task",
    name: "Time on task",
    blurb: "How long a task takes, start to finish.",
    questions: [task],
    unit: "time",
    suggest: ([a]) => `${cap(a)} time on task`,
    howCounted: ([a], unit) =>
      `Median time from starting ${low(a)} to finishing it, in ${unit}. Unfinished attempts don’t count.`,
  },
  {
    key: "error-rate",
    name: "Error rate",
    blurb: "How many attempts at a task hit an error.",
    questions: [task],
    unit: "percent",
    suggest: ([a]) => `${cap(a)} error rate`,
    howCounted: ([a]) => `Percentage of ${low(a)} attempts that show an error, in the measurement period.`,
  },
  {
    key: "conversion",
    name: "Conversion rate",
    blurb: "How many people who reach one step go on to the next.",
    questions: [
      { label: "First step", placeholder: "Visit" },
      { label: "Step you want them to reach", placeholder: "Sign-up" },
    ],
    unit: "percent",
    suggest: ([a, b]) => `${cap(a)} to ${low(b)} conversion rate`,
    howCounted: ([a, b]) =>
      `Percentage of people at “${a}” who reach “${b}”, in the measurement period. Each person counts once.`,
  },
  {
    key: "adoption",
    name: "Feature adoption rate",
    blurb: "How many active people use a feature.",
    questions: [{ label: "Which feature?", placeholder: "Saved views" }],
    unit: "percent",
    suggest: ([a]) => `${cap(a)} adoption rate`,
    howCounted: ([a]) => `Percentage of active people who use ${a} at least once in the measurement period.`,
  },
  {
    key: "csat",
    name: "CSAT",
    blurb: "How many people answer 4 or 5 to “How satisfied are you?”",
    questions: [
      {
        label: "Which survey?",
        placeholder: "Support chat",
        description: "Where people are asked, like after a support chat.",
      },
    ],
    unit: "percent",
    suggest: ([a]) => `${cap(a)} CSAT`,
    howCounted: ([a]) =>
      `Percentage of answers to the ${low(a)} survey that are 4 or 5 out of 5, in the measurement period.`,
  },
  {
    key: "retention",
    name: "Retention rate",
    blurb: "How many new people come back after a set number of days.",
    questions: [{ label: "After how many days?", placeholder: "30", numeric: true }],
    unit: "percent",
    suggest: ([a]) => `${a}-day retention rate`,
    howCounted: ([a]) =>
      `Of the people who first use the product in a period, the percentage who use it again ${a} days later.`,
  },
];

export const standardsMatching = (query: string) => {
  const wanted = query.trim().toLowerCase();
  return wanted
    ? STANDARDS.filter((s) => s.name.toLowerCase().includes(wanted) || s.blurb.toLowerCase().includes(wanted))
    : STANDARDS;
};
