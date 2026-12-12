"use server";

import { revalidatePath } from "next/cache";
import { guardActiveMember, guardCanChange, type MemberAuth } from "@/lib/auth-guard";
import type { MetricChoice, MetricUnit } from "@/lib/metric-definition-rules";
import {
  inlineMetricInputSchema,
  metricDefinitionFieldErrors,
  OWN_METRICS_ADMINS,
  standardMetricDefinition,
} from "@/lib/metric-definition-schema";
import { addOrOfferMetricDefinition } from "@/lib/metrics-library-edits";
import { predictionMetricChoices } from "@/lib/metrics-library-predictions";
import { canChangeThings, createsOwnMetrics, readsWholeWorkspace } from "@/lib/role-rules";
import { STANDARD_METRIC_KEYS, type StandardMetricAnswers, type StandardMetricKey } from "@/lib/standard-metrics";

export type PredictionMetricsResult =
  | {
      metrics: MetricChoice[];
      saved: (MetricChoice | null)[];
      /** Whether the Metrics page is open to this person (not to Guests). */ canOpenLibrary: boolean;
      /** Whether this person can create their own metric from the popup ("Add 'X'"): Admins only (2026-12-12). */
      canCreateMetrics: boolean;
      /** The Standard metrics the popup lists under the library (#529): all seven for Members and Admins. */
      standardMetrics: StandardMetricKey[];
    }
  | { error: string; sessionExpired?: true };

/**
 * The Metrics library as the prediction picker offers it (#198), for anyone who can write a prediction in the
 * workspace. `impact` is the prediction already in the form (the Request being edited, or a recovered draft): any
 * definition it names stays offered, and its older metrics are resolved by position. Nothing is written: a new
 * workspace's library is empty (#530). Members and Admins are also sent the seven Standard metrics (#529), which they
 * add by answering a question; Viewers and Guests, who can't add, get none. Only Admins create their own.
 */
export async function listPredictionMetrics(
  input: { impact: unknown },
  context: { orgId: string },
): Promise<PredictionMetricsResult> {
  const auth = await guardActiveMember(context.orgId, "You can’t use the Metrics library in this workspace.");
  if ("error" in auth) return auth;
  try {
    const choices = await predictionMetricChoices(auth, input?.impact ?? null);
    return {
      ...choices,
      canOpenLibrary: readsWholeWorkspace(auth.role),
      canCreateMetrics: createsOwnMetrics(auth.role),
      standardMetrics: canChangeThings(auth.role) ? [...STANDARD_METRIC_KEYS] : [],
    };
  } catch (error) {
    console.error("[intake] Metrics library read failed:", error);
    return { error: "The Metrics library couldn’t be loaded. Try again." };
  }
}

export type InlineMetricResult =
  | {
      ok: true /** The definition to select: the one just added, or the active one that already had the name. */;
      metric: MetricChoice;
      existing: boolean;
    }
  | { error: string; sessionExpired?: true; fields?: Partial<Record<"name" | "unit", string>> };

const GUEST_REFUSAL =
  "Guests can’t add metrics to the Metrics library. Pick one that’s there, or ask a Member to add it.";

/** Adds through the library, or offers the active definition that already has the name. */
async function addOrOffer(
  auth: MemberAuth,
  values: { name: string; unit: MetricUnit; howCounted: string | null },
): Promise<InlineMetricResult> {
  try {
    const result = await addOrOfferMetricDefinition(auth, auth.userId, values);
    if (!result.existing) {
      revalidatePath("/settings/metrics");
      revalidatePath(`/settings/metrics/${result.metric.id}`);
    }
    return { ok: true, ...result };
  } catch (error) {
    console.error("[intake] Inline metric add failed:", error);
    return { error: "The metric couldn’t be added. Try again; your Request is still here." };
  }
}

/**
 * Creating a metric that isn't in the library from the prediction form (#199): a name, unit and generated definition
 * ("Add 'X'", the one-page Add). The definition is added through the Metrics library, recorded in its history as added
 * by the person, and comes back ready to select. If an active definition already has that name, nothing is added and
 * that one comes back as `existing`, to be offered instead. Admins only (2026-12-12): Members add Standard metrics
 * (`addPredictionStandardMetric`), and Viewers and Guests pick from the library as it is.
 */
export async function addPredictionMetric(
  data: { name: string; unit: string; howCounted?: string | null },
  context: { orgId: string },
): Promise<InlineMetricResult> {
  const parsed = inlineMetricInputSchema.safeParse(data);
  if (!parsed.success)
    return { error: "Check the highlighted fields.", fields: metricDefinitionFieldErrors(parsed.error) };
  const auth = await guardCanChange(context.orgId, GUEST_REFUSAL);
  if ("error" in auth) return auth;
  if (!createsOwnMetrics(auth.role)) return { error: OWN_METRICS_ADMINS };
  return addOrOffer(auth, parsed.data);
}

/**
 * A Standard metric's questions in the popup (#529), for Members and Admins. The server builds the definition from the
 * answers (`standardMetricDefinition`), then adds or offers it as `addPredictionMetric` does.
 */
export async function addPredictionStandardMetric(
  data: StandardMetricAnswers,
  context: { orgId: string },
): Promise<InlineMetricResult> {
  const built = standardMetricDefinition(data);
  if ("error" in built) return built;
  const auth = await guardCanChange(context.orgId, GUEST_REFUSAL);
  if ("error" in auth) return auth;
  return addOrOffer(auth, built.values);
}
