// How a seeded Request and its Goal are written down. Goals take the saved v5 shape the goal editor writes
// (src/lib/request-measurement.ts) and are checked with the app's own schema.

import { expectedImpactSchema, type ExpectedImpact } from "../../src/lib/request-impact";
import { METRICS, metricId, type LabelKey, type Metric, type Person, type Project } from "./demo-cast";

// Goals, in the saved v5 shape the goal editor writes (src/lib/request-measurement.ts)

type Guardrail = [Metric, "at_most" | "at_least" | "less_than" | "greater_than", number, number?];
type GoalOptions = { window?: 7 | 14 | 30 | 90; audience?: string; platform?: "all" | "web"; guardrails?: Guardrail[] };

function scope({ window = 30, audience, platform = "all" }: GoalOptions) {
  return {
    audience: audience ? ("custom" as const) : ("all" as const),
    audienceName: audience ?? "",
    platform,
    platformName: "",
    windowDays: window,
    exactDates: false,
    startDate: "",
    endDate: "",
  };
}

function guardrails(options: GoalOptions) {
  return (options.guardrails ?? []).map(([metric, operator, limit, current]) => ({
    key: "definition" as const,
    definitionId: metricId[metric],
    name: METRICS[metric].name,
    unit: METRICS[metric].unit,
    current: current ?? null,
    noBaseline: false as const,
    operator,
    limit,
  }));
}

/** A Metric goal: from `current` to `target`. A null `current` is a new capability with no baseline. */
export function metricGoal(
  metric: Metric,
  current: number | null,
  target: number,
  options: GoalOptions = {},
): ExpectedImpact {
  return expectedImpactSchema.parse({
    kind: "measurement",
    version: 5,
    primary: {
      key: "definition",
      definitionId: metricId[metric],
      name: METRICS[metric].name,
      unit: METRICS[metric].unit,
      current,
      target,
      noBaseline: current === null,
      check: "",
    },
    measurement: scope(options),
    guardrails: guardrails(options),
  });
}

/** A Verified result: a pass/fail check in the team's own words. */
export function checkGoal(result: string, steps: string, pass: string, options: GoalOptions = {}): ExpectedImpact {
  return expectedImpactSchema.parse({
    kind: "measurement",
    version: 5,
    primary: {
      key: "check",
      definitionId: null,
      name: "",
      unit: "",
      current: null,
      target: null,
      noBaseline: false,
      check: "custom",
      checkDetails: { result, steps, pass },
    },
    measurement: scope(options),
    guardrails: guardrails(options),
  });
}

// The Requests. Days are counted back from now; a Request's status follows from which of them it has.

export type Seed = {
  key: string;
  title: string;
  description: string;
  by: Person;
  created: number;
  project?: Project;
  type?: "bug" | "improvement" | "new_feature";
  labels?: LabelKey[];
  priority?: "urgent" | "high" | "medium" | "low";
  /** What the AI gate made of it; a solution or hybrid carries the reframed problem the submitter confirmed. */
  gate?: { classification: "solution" | "hybrid"; problem: string; solution: string };
  goal?: ExpectedImpact;
  noImpact?: string;
  prd?: boolean;
  affected?: string;
  evidence?: string;
  link?: string;
  /** A Guest's submission, filed with no goal; `takenOn` is the Member who became its Requester, and when. */
  guest?: { takenOn?: [Person, number] };
  followUpOf?: string;
  assignee?: Person;
  pickedUp?: number;
  done?: number;
  release?: { days: number; evidence: string; before?: number };
  closure?: { days: number; actual: number | boolean; guardrails?: number[]; evidence: string; learned?: string };
  comments?: [Person, number, string][];
};
