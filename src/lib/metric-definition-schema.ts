import * as z from "zod";
import {
  METRIC_DEFINITION_MESSAGES,
  METRIC_HOW_COUNTED_MAX,
  METRIC_LINK_MAX,
  METRIC_NAME_MAX,
  METRIC_UNITS,
  METRIC_WEB_LINK,
  type MetricDefinitionField,
  type MetricUnit,
} from "./metric-definition-rules";
import {
  buildStandardMetric,
  STANDARD_ANSWER_MAX,
  STANDARD_METRIC_KEYS,
  STANDARD_METRICS,
  standardMetric,
} from "./standard-metrics";

/**
 * The server's parse of Metric definitions (#197, #199). Only the server actions import this file: the forms check
 * with `metricDefinitionProblems` (metric-definition-rules.ts), which gives the same answers without zod, so the
 * Metrics pages don't carry zod in their first load (#256).
 */

/** Blank optional text is saved as nothing. */
const optionalText = (max: number, tooLong: string) =>
  z
    .string()
    .nullish()
    .transform((value) => value?.trim() || null)
    .refine((value) => value === null || value.length <= max, tooLong);

/** What someone gives when adding or editing a Metric definition (#197). */
export const metricDefinitionInputSchema = z.object({
  name: z
    .string({ error: METRIC_DEFINITION_MESSAGES.nameMissing })
    .trim()
    .min(1, METRIC_DEFINITION_MESSAGES.nameMissing)
    .max(METRIC_NAME_MAX, METRIC_DEFINITION_MESSAGES.nameTooLong),
  unit: z.enum(METRIC_UNITS, { error: METRIC_DEFINITION_MESSAGES.unit }),
  link: optionalText(METRIC_LINK_MAX, METRIC_DEFINITION_MESSAGES.linkTooLong).refine(
    (value) => value === null || METRIC_WEB_LINK.test(value),
    METRIC_DEFINITION_MESSAGES.linkNotWeb,
  ),
  howCounted: optionalText(METRIC_HOW_COUNTED_MAX, METRIC_DEFINITION_MESSAGES.howCountedTooLong),
});
export type MetricDefinitionInput = z.output<typeof metricDefinitionInputSchema>;

/** What adding a metric from the prediction form asks for (#199): the name, unit and generated definition. */
export const inlineMetricInputSchema = metricDefinitionInputSchema
  .pick({ name: true, unit: true, howCounted: true })
  .transform(({ name, unit, howCounted }) => ({ name: name.replace(/\s+/g, " "), unit, howCounted }));

const standardAnswersSchema = z.object({
  key: z.enum(STANDARD_METRIC_KEYS),
  answers: z
    .array(z.string().max(STANDARD_ANSWER_MAX))
    .max(Math.max(...STANDARD_METRICS.map((metric) => metric.questions.length))),
  unit: z.enum(["seconds", "minutes"]).optional(),
  name: z.string().max(METRIC_NAME_MAX).optional(),
});

const STANDARD_ANSWERS_MISSING = "Answer each question to add the metric.";

/** A Member's "Describe your own", refused on the server (2026-12-12): only Admins create the workspace's own metrics. */
export const OWN_METRICS_ADMINS =
  "Only Admins can create metrics. Add a Standard metric, or ask an Admin to create it.";

/**
 * The Metric definition a Standard metric's answers make (2026-12-12), built here on the server from the answers, as
 * the form builds its preview: the counting line and unit are always the Standard metric's own, so a Member, who may
 * add Standard metrics but not describe their own, can't send any other definition. Only the answers and the name are
 * the person's words.
 */
export function standardMetricDefinition(
  data: unknown,
):
  | { ok: true; values: { name: string; unit: MetricUnit; howCounted: string } }
  | { error: string; fields?: { name: string } } {
  const parsed = standardAnswersSchema.safeParse(data);
  if (!parsed.success) return { error: STANDARD_ANSWERS_MISSING };
  const { key, ...input } = parsed.data;
  const built = buildStandardMetric(standardMetric(key), input);
  if (built.ok) return { ok: true, values: built.values };
  if (built.name) return { error: built.name, fields: { name: built.name } };
  return { error: STANDARD_ANSWERS_MISSING };
}

/** The first problem with each field, for showing beside it. */
export function metricDefinitionFieldErrors(error: z.ZodError): Partial<Record<MetricDefinitionField, string>> {
  const errors: Partial<Record<MetricDefinitionField, string>> = {};
  for (const issue of error.issues) {
    const field = issue.path[0] as MetricDefinitionField;
    errors[field] ??= issue.message;
  }
  return errors;
}
