import type { ReactNode } from "react";
import { plannedDay } from "@/lib/dates";
import { guardrailComparisonPhrase, type GuardrailOperator } from "@/lib/guardrail-comparison";
import { goalText } from "@/lib/impact-presenter";
import { measurementAudienceLabel } from "@/lib/measurement-audience";
import { passFailDetails } from "@/lib/pass-fail-check";
import type { ExpectedImpact, IncompleteMeasurement } from "@/lib/request-impact";
import {
  measurementMetricLabel,
  measurementPlatformLabel,
  measurementUnitLabel,
  type MeasurementPlan,
} from "@/lib/request-measurement";
import {
  agreedResult,
  EXCEPTION_REASON_OPTIONS,
  guardrailHeld,
  type OutcomeClosure,
  type OutcomeException,
} from "@/lib/request-outcome";
import { passFailText, resultAgainstGoal, resultValueText } from "@/lib/result-phrasing";
import detailStyles from "./detail.module.css";
import styles from "./goal-summary.module.css";
import { SectionHeading } from "./section-heading";

type Guardrail = { metric: string; operator: GuardrailOperator; limit: number | null; unit: string };

/** The goal as it reads in one shape: what it aims for, the numbers, its guardrails and the rest of its plan. */
type GoalShape = {
  /** The metric and its goal ("Invoices paid by due date", "70% (from 58%)"), or the goal in its own words. */
  aim: { metric: string; value: string | null } | { words: string };
  /** The current value, when the goal needs one said on its own: missing, not measured, or new. */
  current: string | null;
  /** A Pass/fail check's How to check and It passes when. */
  check: { steps: string; pass: string } | null;
  guardrails: Guardrail[];
  /** Audience · Platform · measurement dates · Data: source · Check in. */
  context: string[];
};

function measurementShape(plan: MeasurementPlan, metricNames?: Record<string, string>) {
  const { primary, measurement } = plan;
  const name = (metric: Pick<MeasurementPlan["primary"], "key" | "name" | "unit"> & { definitionId?: string | null }) =>
    (metric.key === "definition" && metric.definitionId && metricNames?.[metric.definitionId]) ||
    measurementMetricLabel(metric);
  const guardrails = plan.guardrails.map((g) => ({
    metric: name(g),
    operator: g.operator,
    limit: g.limit,
    unit: measurementUnitLabel(g.unit),
  }));
  const context = [
    measurementAudienceLabel(measurement),
    measurementPlatformLabel(measurement),
    measurement.exactDates
      ? `${plannedDay(measurement.startDate)} to ${plannedDay(measurement.endDate)}`
      : `${measurement.windowDays} days after release`,
  ];
  if (primary.key === "check") {
    const check = passFailDetails(primary);
    return {
      aim: { words: check.result },
      current: null,
      check: check.steps || check.pass ? { steps: check.steps, pass: check.pass } : null,
      guardrails,
      context,
    } satisfies GoalShape;
  }
  const unit = measurementUnitLabel(primary.unit);
  const baseline = primary.noBaseline ? null : primary.current;
  return {
    aim: {
      metric: name(primary),
      value:
        primary.target === null
          ? null
          : goalText({ form: "numeric", metric: name(primary), unit, baseline, target: primary.target }),
    },
    current: primary.noBaseline
      ? "No existing data for this new feature"
      : primary.current === null
        ? "Current value: required before pickup"
        : primary.target === null
          ? `Current value: ${resultValueText(primary.current, unit)}`
          : null,
    check: null,
    guardrails,
    context,
  } satisfies GoalShape;
}

function legacyShape(impact: Exclude<ExpectedImpact, { kind: "measurement" }> | IncompleteMeasurement): GoalShape {
  const measurement = impact.measurement;
  const context = [
    ...(measurement?.audience
      ? [measurementAudienceLabel({ audience: measurement.audience, audienceName: measurement.audienceName })]
      : []),
    ...(measurement?.platform
      ? [measurementPlatformLabel({ platform: measurement.platform, platformName: measurement.platformName })]
      : []),
    ...(measurement?.exactDates ? [`${plannedDay(measurement.startDate)} to ${plannedDay(measurement.endDate)}`] : []),
    ...(impact.source ? [`Data: ${impact.source}`] : []),
    ...(impact.reviewAfterDays === null
      ? []
      : [`Check in ${impact.reviewAfterDays} ${impact.reviewAfterDays === 1 ? "day" : "days"}`]),
  ];
  const guardrails = [...(impact.guardrail ? [impact.guardrail] : []), ...(impact.additionalGuardrails ?? [])];
  if (impact.kind === "verification")
    return { aim: { words: impact.result }, current: null, check: null, guardrails, context };
  return {
    aim: {
      metric: impact.metric,
      value:
        impact.target === null
          ? null
          : goalText({
              form: "numeric",
              metric: impact.metric,
              unit: impact.unit,
              baseline: impact.baseline,
              target: impact.target,
            }),
    },
    current:
      impact.baseline === null
        ? "Current value: not measured yet"
        : impact.target === null
          ? `Current value: ${resultValueText(impact.baseline, impact.unit)}`
          : null,
    check: null,
    guardrails,
    context,
  };
}

/** What a closure says in the Result's place: the result against the goal, or why there is none. */
function resultOf(closure: OutcomeClosure | OutcomeException) {
  if (closure.kind === "exception") {
    const label = EXCEPTION_REASON_OPTIONS.find((option) => option.value === closure.reasonCode)?.label;
    return { words: `Closed without a result: ${label ?? closure.reasonCode}`, reason: closure.reason || null };
  }
  if (closure.primary.kind === "pass_fail") return { words: passFailText(closure.primary.passed), reason: null };
  const agreed = agreedResult(closure.expected);
  return {
    words: resultAgainstGoal(closure.primary.actual, {
      unit: closure.primary.unit,
      baseline: agreed.baseline,
      target: agreed.target,
    }),
    reason: null,
  };
}

function Prose({ children }: { children: ReactNode }) {
  return <p className={`${styles.prose} ${detailStyles.prose}`}>{children}</p>;
}

function Learned({ words }: { words: string }) {
  return (
    <div className={styles.learned}>
      <SectionHeading level={3} className={styles.learnedHeading}>
        What we learned
      </SectionHeading>
      <Prose>{words}</Prose>
    </div>
  );
}

/**
 * A closure without a result where no Goal stands beside it (a No measurable impact Request, #719): the Result's
 * words and reason, then What we learned, in the No measurable impact section.
 */
export function ClosureWithoutResult({ closure }: { closure: OutcomeException }) {
  const result = resultOf(closure);
  return (
    <>
      <p className={styles.aim}>
        <span className={styles.label}>Result</span> {result.words}
      </p>
      {result.reason && <Prose>{result.reason}</Prose>}
      {closure.learned && <Learned words={closure.learned} />}
    </>
  );
}

/**
 * A Request's Goal section (#261), in one shape for every goal (#719, spec #715): "Goal" once, then the metric and its
 * goal on one line at the body's size, each guardrail on a quiet line, and one quiet line for the rest of the plan.
 * Once Closed (`closure`), the Result sits beside the goal, each guardrail says held or breached, and What we learned
 * follows; a closure without a result shows its reason in the Result's place. Written parts stop at the prose measure.
 * Request detail passes id="expected-impact", a stable region its bar and stories address; the heading takes
 * `${id}-heading`. `metricNames`: each Metric definition's current name by reference (#198).
 */
export function ExpectedImpactSummary({
  impact,
  id,
  metricNames,
  closure = null,
}: {
  impact: ExpectedImpact | IncompleteMeasurement;
  id?: string;
  metricNames?: Record<string, string>;
  closure?: OutcomeClosure | OutcomeException | null;
}) {
  const shape = impact.kind === "measurement" ? measurementShape(impact, metricNames) : legacyShape(impact);
  const result = closure ? resultOf(closure) : null;
  // The closure keeps the agreed guardrails in the plan's order, each with its actual value.
  const actuals = closure?.kind === "measured" ? closure.guardrails : [];
  return (
    <section
      id={id}
      aria-label={id ? undefined : "Goal"}
      aria-labelledby={id ? `${id}-heading` : undefined}
      className={styles.summary}
    >
      <SectionHeading level={2} id={id ? `${id}-heading` : undefined} className={detailStyles.sectionHeading}>
        Goal
      </SectionHeading>
      <div className={styles.aimRow}>
        {"words" in shape.aim ? (
          <Prose>{shape.aim.words}</Prose>
        ) : (
          <p className={styles.aim}>
            {shape.aim.metric}
            {shape.aim.value && (
              <>
                {" · "}
                <span className={styles.number}>{shape.aim.value}</span>
              </>
            )}
          </p>
        )}
        {result && (
          <p className={styles.aim} data-goal-result="">
            <span className={styles.label}>Result</span> <span className={styles.number}>{result.words}</span>
          </p>
        )}
      </div>
      {shape.current && <p className={styles.quiet}>{shape.current}</p>}
      {result?.reason && <Prose>{result.reason}</Prose>}
      {shape.check && (
        <dl className={styles.check}>
          {shape.check.steps && (
            <div>
              <dt className={styles.label}>How to check</dt>
              <dd className={`${styles.prose} ${detailStyles.prose}`}>{shape.check.steps}</dd>
            </div>
          )}
          {shape.check.pass && (
            <div>
              <dt className={styles.label}>It passes when</dt>
              <dd className={`${styles.prose} ${detailStyles.prose}`}>{shape.check.pass}</dd>
            </div>
          )}
        </dl>
      )}
      {shape.guardrails.length > 0 && (
        <ul aria-label="Guardrails" className={styles.guardrails}>
          {shape.guardrails.map((g, index) => {
            const actual = actuals[index];
            return (
              <li key={index} className={styles.quiet}>
                {g.metric} stays {guardrailComparisonPhrase[g.operator]}
                {g.limit !== null && ` ${resultValueText(g.limit, g.unit)}`}
                {actual &&
                  ` · ${guardrailHeld(actual) ? "held" : "breached"} at ${resultValueText(actual.actual, actual.unit)}`}
              </li>
            );
          })}
        </ul>
      )}
      {shape.context.length > 0 && <p className={styles.context}>{shape.context.join(" · ")}</p>}
      {closure?.learned && <Learned words={closure.learned} />}
    </section>
  );
}
