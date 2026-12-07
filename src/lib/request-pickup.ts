import { guestPickupRefusal, type GuestSubmissionState, type PickupBlock } from "./guest-submission";
import { measurementReadiness } from "./request-measurement";
import { PRD_REQUIRED } from "./request-prd";

/** The saved facts pickup readiness reads. */
export type PickupFacts = {
  guestSubmission: GuestSubmissionState | null;
  expectedImpact: unknown;
  requestType: string | null;
  noMeasurableImpactReason: string | null;
  prdUrl: string | null;
  prdAttachmentId: string | null;
};

/**
 * Whether a Request's goal needs a PRD it doesn't have (#497): a saved Metric or Pass/fail check (No measurable impact
 * saves no goal) with neither a link nor a file. Only the goal counts, never labels. The database's twin is
 * request_measurement_ready() (0058).
 */
export function missingPrd(request: Pick<PickupFacts, "expectedImpact" | "prdUrl" | "prdAttachmentId">): boolean {
  return request.expectedImpact != null && !request.prdUrl && !request.prdAttachmentId;
}

/**
 * Why an Open Request can't be picked up yet, or null: the first of a Guest submission to take on, its goal to set,
 * the measurement plan to finish (#212, #153), then the PRD (#534). Every surface shows it and transitionRequests
 * refuses with it, so one reason reads the same everywhere.
 */
export function pickupBlock(request: PickupFacts): PickupBlock | null {
  const plan = measurementReadiness(request.expectedImpact, request.requestType);
  return (
    guestPickupRefusal(request) ??
    (plan ? { code: "plan", reason: plan } : null) ??
    (missingPrd(request) ? PRD_REQUIRED : null)
  );
}
