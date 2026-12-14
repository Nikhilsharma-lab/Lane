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

// 2026-12-12 (journey-create-to-pickup §4.2, Nikhil): when the gate reframed the Request, the review tells the
// requester to start with the problem, so the habit forms. A problem-shaped Request gets no notice. Editing a Request
// saves changes rather than creating one, so its body ends differently.
export const reframeCoaching: Record<
  Exclude<TriageResult["classification"], "problem">,
  { tone: "warning" | "info"; title: string; body: string; editBody: string }
> = {
  solution: {
    tone: "warning",
    title: "This is a solution, not a problem",
    body: "Describe the problem first: who is affected and what goes wrong. Lane rewrote yours as a problem below. Check it, then create the Request.",
    editBody:
      "Describe the problem first: who is affected and what goes wrong. Lane rewrote yours as a problem below. Check it, then save your changes.",
  },
  hybrid: {
    tone: "info",
    title: "Next time, start with the problem",
    body: "Lane put the problem first and kept your suggested change. Check both, then create the Request.",
    editBody: "Lane put the problem first and kept your suggested change. Check both, then save your changes.",
  },
};
