import type { ExpectedImpactDraft, PlanImpactDraft } from "./request-impact";
import { createEmptyMeasurementPlan, createMeasurementPrimary } from "./request-measurement";
import {
  measurementEditorChanges,
  measurementEditorValue,
  type EditorPlan,
  type EditorPrimary,
} from "./request-measurement-editor";

/** The Goal section's three cards (#525), in the order they show. */
export type GoalCard = "metric" | "check" | "none";

/** #491's copy for each card. */
export const GOAL_CARDS: { value: GoalCard; label: string; description: string }[] = [
  {
    value: "metric",
    label: "Metric",
    description:
      "A number that should move after release, such as sign-up rate. Pick it from the Metrics library and say where it should end up.",
  },
  {
    value: "check",
    label: "Pass/fail check",
    description: "A yes-or-no result someone can confirm after release, such as “keyboard users can finish checkout”.",
  },
  {
    value: "none",
    label: "No measurable impact",
    description:
      "Nothing to measure after release, such as a design bug, an asset, a copy change or design debt. Say why; it’s left out of every total.",
  },
];

/** The card a goal selects. Nothing is selected until someone chooses; labels never choose (#491). */
export function goalCardOf(impact: ExpectedImpactDraft | null | undefined): GoalCard | null {
  if (!impact) return null;
  if (impact.kind === "no_measurable_impact") return "none";
  if (impact.kind === "verification") return "check";
  if (impact.kind === "metric") return "metric";
  return impact.primary.key === "check" ? "check" : "metric";
}

/**
 * What each card held when the person last left it, for this session only. The measured cards share one plan (its
 * guardrails, audience, platform, window and evidence source) and keep their own main goal.
 */
export type GoalDrafts = {
  plan?: PlanImpactDraft;
  primaries: Partial<Record<"metric" | "check", Pick<EditorPlan, "primary" | "verificationResult">>>;
  reason?: string;
};
export const NO_GOAL_DRAFTS: GoalDrafts = { primaries: {} };

/** Chooses a card: the goal to show under it, and the drafts kept for the others. Only the chosen card's goal is in
 * `impact`, which is what a save writes. */
export function chooseGoalCard(
  impact: ExpectedImpactDraft | null,
  drafts: GoalDrafts,
  card: GoalCard,
): { impact: ExpectedImpactDraft; drafts: GoalDrafts } {
  const from = goalCardOf(impact);
  if (impact && from === card) return { impact, drafts };
  const kept: GoalDrafts = { ...drafts, primaries: { ...drafts.primaries } };
  if (impact?.kind === "no_measurable_impact") kept.reason = impact.reason;
  else if (impact && (from === "metric" || from === "check")) {
    const { primary, verificationResult } = measurementEditorValue(impact);
    kept.plan = impact;
    kept.primaries[from] = { primary, ...(verificationResult !== undefined ? { verificationResult } : {}) };
  }
  if (card === "none") return { impact: { kind: "no_measurable_impact", reason: kept.reason ?? "" }, drafts: kept };
  const base = kept.plan ?? createEmptyMeasurementPlan();
  const { primary: _left, verificationResult: _leftResult, ...shared } = measurementEditorValue(base);
  const goal = kept.primaries[card] ?? {
    primary: createMeasurementPrimary(card === "check" ? "check" : "") as EditorPrimary,
  };
  return { impact: measurementEditorChanges({ ...shared, ...goal }, base), drafts: kept };
}
