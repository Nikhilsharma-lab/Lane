import { plannedDay } from "@/lib/dates";
import { formatGuardrail, type ExpectedImpact, type IncompleteMeasurement } from "@/lib/request-impact";
import { goalText } from "@/lib/impact-presenter";
import { MeasurementPlanSummary } from "./measurement-plan-summary";
import { measurementAudienceLabel } from "@/lib/measurement-audience";
import { measurementPlatformLabel } from "@/lib/request-measurement";
import detailStyles from "./detail.module.css";
import { SectionHeading } from "./section-heading";

/** A Request's Goal section (#261). Plan item 2.5: Request detail passes id="expected-impact", a stable region its strip and stories address; the heading takes `${id}-heading`. */
export function ExpectedImpactSummary({
  impact,
  id,
  metricNames,
}: {
  impact: ExpectedImpact | IncompleteMeasurement;
  id?: string;
  metricNames?: Record<string, string>;
}) {
  if (impact.kind === "measurement") return <MeasurementPlanSummary id={id} plan={impact} metricNames={metricNames} />;
  const values =
    impact.kind === "metric"
      ? [
          { label: "Metric", value: impact.metric },
          ...(impact.target === null || impact.baseline === null
            ? [
                {
                  label: "Current value",
                  value: impact.baseline === null ? "Not measured yet" : `${impact.baseline} ${impact.unit}`,
                },
              ]
            : []),
          {
            label: "Goal",
            value:
              impact.target === null
                ? ""
                : goalText({
                    form: "numeric",
                    metric: impact.metric,
                    unit: impact.unit,
                    baseline: impact.baseline,
                    target: impact.target,
                  }),
          },
        ]
      : [{ label: "Goal", value: impact.result }];

  return (
    <section
      id={id}
      aria-label={id ? undefined : "Goal"}
      aria-labelledby={id ? `${id}-heading` : undefined}
      className="space-y-3"
    >
      <SectionHeading level={2} id={id ? `${id}-heading` : undefined} className={detailStyles.sectionHeading}>
        Goal
      </SectionHeading>
      <dl className="grid gap-4 sm:grid-cols-2">
        {[
          ...values,
          ...[...(impact.guardrail ? [impact.guardrail] : []), ...(impact.additionalGuardrails ?? [])].flatMap(
            (guardrail, index) => [
              { label: index ? `Guardrail ${index + 1}` : "Guardrail metric", value: formatGuardrail(guardrail) },
            ],
          ),
          ...(impact.measurement?.audience
            ? [
                {
                  label: "Audience",
                  value: measurementAudienceLabel({
                    audience: impact.measurement.audience,
                    audienceName: impact.measurement.audienceName,
                  }),
                },
              ]
            : []),
          ...(impact.measurement?.platform
            ? [
                {
                  label: "Platform",
                  value: measurementPlatformLabel({
                    platform: impact.measurement.platform,
                    platformName: impact.measurement.platformName,
                  }),
                },
              ]
            : []),
          ...(impact.measurement?.exactDates
            ? [
                {
                  label: "Measurement dates",
                  value: `${plannedDay(impact.measurement.startDate)} to ${plannedDay(impact.measurement.endDate)}`,
                },
              ]
            : []),
          ...(impact.source ? [{ label: "Data source", value: impact.source }] : []),
          ...(impact.reviewAfterDays === null
            ? []
            : [
                {
                  label: "Check in",
                  value: `${impact.reviewAfterDays} ${impact.reviewAfterDays === 1 ? "day" : "days"}`,
                },
              ]),
        ]
          .filter(({ value }) => value !== "")
          .map(({ label, value }) => (
            <div key={label} className="min-w-0 space-y-1 sm:first:col-span-2">
              <dt className="text-sm font-medium">{label}</dt>
              <dd className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{value}</dd>
            </div>
          ))}
      </dl>
    </section>
  );
}
