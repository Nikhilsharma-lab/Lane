import { describe, expect, it } from "vitest";
import { chooseGoalCard, goalCardOf, NO_GOAL_DRAFTS, type GoalDrafts } from "./goal-cards";
import { setGoalSourceSchema } from "./request-edit";
import type { ExpectedImpactDraft } from "./request-impact";
import { createEmptyMeasurementPlan, type MeasurementPlanDraft } from "./request-measurement";

// #525 (#491): the Goal section's three cards, Metric, Pass/fail check and No measurable impact.
const SIGNUPS = "0b0b0b0b-0000-4000-8000-000000000001";
const ERRORS = "0b0b0b0b-0000-4000-8000-000000000002";

function metricPlan(): MeasurementPlanDraft {
  const plan = createEmptyMeasurementPlan();
  return {
    ...plan,
    primary: {
      ...plan.primary,
      key: "definition",
      definitionId: SIGNUPS,
      name: "Signups",
      unit: "count",
      current: 120,
      target: 150,
    },
    measurement: { ...plan.measurement, platform: "ios", windowDays: 14 },
    guardrails: [
      {
        key: "definition",
        definitionId: ERRORS,
        name: "Errors",
        unit: "percent",
        current: 2,
        noBaseline: false,
        operator: "at_most",
        limit: 3,
      },
    ],
  };
}

/** Chooses each card in turn, as a person clicking through them would. */
function choose(start: ExpectedImpactDraft | null, ...cards: Parameters<typeof chooseGoalCard>[2][]) {
  let impact = start;
  let drafts: GoalDrafts = NO_GOAL_DRAFTS;
  for (const card of cards) ({ impact, drafts } = chooseGoalCard(impact, drafts, card));
  return { impact, drafts };
}

describe("which card a goal selects", () => {
  it("selects nothing when no goal has been chosen", () => {
    expect(goalCardOf(null)).toBeNull();
    expect(goalCardOf(undefined)).toBeNull();
  });

  it("selects the card that matches a saved goal, in the current and the older formats", () => {
    expect(goalCardOf(metricPlan())).toBe("metric");
    expect(
      goalCardOf({
        ...metricPlan(),
        primary: { ...createEmptyMeasurementPlan().primary, key: "check", check: "keyboard" },
      }),
    ).toBe("check");
    expect(goalCardOf({ kind: "no_measurable_impact", reason: "A copy change" })).toBe("none");
    expect(
      goalCardOf({
        kind: "metric",
        metric: "Signups",
        baseline: 1,
        target: 2,
        unit: "count",
        source: "",
        reviewAfterDays: 30,
      }),
    ).toBe("metric");
    expect(
      goalCardOf({ kind: "verification", result: "Keyboard users finish checkout", source: "", reviewAfterDays: 30 }),
    ).toBe("check");
  });
});

describe("choosing a card", () => {
  it("starts each card empty the first time, with nothing carried from an unchosen goal", () => {
    expect(goalCardOf(choose(null, "metric").impact)).toBe("metric");
    expect(choose(null, "metric").impact).toEqual(createEmptyMeasurementPlan());
    const check = choose(null, "check").impact;
    expect(check).toMatchObject({
      kind: "measurement",
      primary: { key: "check", check: "", unit: "" },
      guardrails: [],
    });
    expect(choose(null, "none").impact).toEqual({ kind: "no_measurable_impact", reason: "" });
  });

  it("holds only the chosen card's goal: a Pass/fail check carries no metric", () => {
    const { impact } = choose(metricPlan(), "check");
    expect(impact).toMatchObject({
      primary: { key: "check", definitionId: null, name: "", current: null, target: null },
    });
  });

  it("keeps what was entered under each card when switching Metric, Pass/fail check and back", () => {
    let { impact, drafts } = choose(metricPlan(), "check");
    const check = { ...(impact as MeasurementPlanDraft) };
    check.primary = {
      ...check.primary,
      check: "custom",
      checkDetails: { result: "Export", steps: "Open", pass: "PDF" },
    };
    ({ impact, drafts } = chooseGoalCard(check, drafts, "metric"));
    expect(impact).toEqual(metricPlan());
    ({ impact, drafts } = chooseGoalCard(impact, drafts, "check"));
    expect(impact).toEqual(check);
  });

  it("carries guardrails, audience, platform and the window across, whichever card changed them", () => {
    let { impact, drafts } = choose(metricPlan(), "check");
    expect(impact).toMatchObject({ measurement: metricPlan().measurement, guardrails: metricPlan().guardrails });
    const plan = impact as MeasurementPlanDraft;
    const changed = {
      ...plan,
      measurement: { ...plan.measurement, audience: "new" as const, windowDays: 90 as const },
      guardrails: [],
    };
    ({ impact, drafts } = chooseGoalCard(changed, drafts, "metric"));
    expect(impact).toMatchObject({ primary: metricPlan().primary, measurement: changed.measurement, guardrails: [] });
  });

  it("keeps the measured goal and the reason when going through No measurable impact", () => {
    let { impact, drafts } = choose(metricPlan(), "none");
    ({ impact, drafts } = chooseGoalCard({ kind: "no_measurable_impact", reason: "A design bug" }, drafts, "check"));
    expect(impact).toMatchObject({ primary: { key: "check" }, guardrails: metricPlan().guardrails });
    ({ impact, drafts } = chooseGoalCard(impact, drafts, "none"));
    expect(impact).toEqual({ kind: "no_measurable_impact", reason: "A design bug" });
    ({ impact, drafts } = chooseGoalCard(impact, drafts, "metric"));
    expect(impact).toEqual(metricPlan());
  });

  it("changes nothing when the chosen card is chosen again", () => {
    const plan = metricPlan();
    expect(chooseGoalCard(plan, NO_GOAL_DRAFTS, "metric")).toEqual({ impact: plan, drafts: NO_GOAL_DRAFTS });
  });

  it("switches an older saved Metric to a Pass/fail check and back in its own format", () => {
    const older: ExpectedImpactDraft = {
      kind: "metric",
      metric: "Signups",
      baseline: 10,
      target: 20,
      unit: "count",
      source: "Analytics",
      reviewAfterDays: 30,
      guardrail: { metric: "Errors", operator: "at_most", limit: 3, unit: "%" },
    };
    let { impact, drafts } = choose(older, "check");
    expect(impact).toMatchObject({
      kind: "verification",
      result: "",
      source: "Analytics",
      reviewAfterDays: 30,
      guardrail: older.guardrail,
    });
    ({ impact, drafts } = chooseGoalCard(impact, drafts, "metric"));
    expect(impact).toEqual(older);
  });
});

// "Set the goal" exists to set it: sending with no card chosen names what's missing, as New Request does.
describe("Set the goal", () => {
  const values = {
    title: "Guest asks for dark mode",
    description: "The dashboard is too bright at night.",
    affectedPeople: "",
    desiredChange: "",
    observedEvidence: "",
    uncertainty: "",
    usefulLink: "",
    projectId: null,
    requestType: null,
    priority: "none",
  };

  it("refuses to send with no card chosen, with “Choose a goal”", () => {
    const issues = setGoalSourceSchema.safeParse({ ...values, expectedImpact: null }).error?.issues;
    expect(issues?.map(({ path, message }) => ({ path, message }))).toEqual([
      { path: ["expectedImpact"], message: "Choose a goal" },
    ]);
  });

  it("sends once a card is chosen", () => {
    const goal = { kind: "no_measurable_impact", reason: "A copy change" };
    expect(setGoalSourceSchema.safeParse({ ...values, expectedImpact: goal }).success).toBe(true);
  });
});
