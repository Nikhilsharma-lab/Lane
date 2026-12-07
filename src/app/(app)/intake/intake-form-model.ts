"use client";

import type { TriageResult } from "@/lib/ai/triage";
import type { RequestInput } from "@/lib/request-schema";
import { expectedImpactDraftSchema, type ExpectedImpactDraft } from "@/lib/request-impact";
import { createEmptyMeasurementPlan } from "@/lib/request-measurement";

export type Stage =
  | "compose"
  | "checking"
  | "framing"
  | "creating"
  | "uploading"
  | "attachment_recovery"
  | "uploads_checking"
  | "uploads_lost"
  | "complete";

export const reveal =
  "motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-200 motion-safe:ease-out";

/** The draft's Expected impact as the editors read it; an empty form starts a new measurement plan. */
export const parseExpectedImpact = (value: unknown): ExpectedImpactDraft =>
  expectedImpactDraftSchema.parse(value) ?? createEmptyMeasurementPlan();
export const hasText = (value: string | undefined) => Boolean(value);
/** The fields whose values the compose step renders; the title and description are never among them. */
export const shownFields = [
  "affectedPeople",
  "desiredChange",
  "observedEvidence",
  "uncertainty",
  "projectId",
  "requestType",
  "priority",
  "labelKeys",
] as const;

export const emptyRequest: RequestInput = {
  title: "",
  description: "",
  affectedPeople: "",
  desiredChange: "",
  observedEvidence: "",
  uncertainty: "",
  usefulLink: "",
  projectId: null,
  requestType: null,
  priority: "none",
  expectedImpact: createEmptyMeasurementPlan(),
};

/** #285 (C20): the Goal section's two choices, each saying what it means. */
export const GOAL_CHOICES = [
  {
    value: "measure",
    label: "Measure a result",
    description: "A metric or a pass/fail check, compared after release.",
  },
  {
    value: "none",
    label: "No measurable impact",
    description: "Operational work. Its reason is kept, and it is left out of every total.",
  },
];

export const earlierDraftFields = [
  { name: "affectedPeople", label: "Users" },
  // Plan item 2.5 (decision D5): the same words as Request detail.
  { name: "desiredChange", label: "Desired change" },
  { name: "observedEvidence", label: "Supporting information" },
  { name: "uncertainty", label: "Open questions" },
] as const;

// The review says when Lane's AI suggested the problem; a problem-shaped
// Request needs no line of its own.
export const aiAttribution: Record<Exclude<TriageResult["classification"], "problem">, string> = {
  solution:
    "Lane’s AI suggested a problem to solve from your description. Edit anything that doesn’t match what you know.",
  hybrid: "Lane’s AI suggested a problem to solve from your description. Your suggested change will also be saved.",
};
