"use client";

import type { TriageResult } from "@/lib/ai/triage";
import type { RequestInput } from "@/lib/request-schema";
import { expectedImpactDraftSchema, type ExpectedImpactDraft } from "@/lib/request-impact";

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

/** The draft's goal as the editors read it; null until a Goal card is chosen (#525). */
export const parseExpectedImpact = (value: unknown): ExpectedImpactDraft | null =>
  expectedImpactDraftSchema.parse(value);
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
  prdUrl: "",
  prdFile: false,
  prdFromParent: false,
  projectId: null,
  requestType: null,
  priority: "none",
  // #525: nothing is chosen on a new Request; the person filing it picks a Goal card.
  expectedImpact: null,
};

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
