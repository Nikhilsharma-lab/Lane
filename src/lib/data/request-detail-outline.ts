import "server-only";

import type { MemberAuth } from "@/lib/auth-guard";
import { agreedAudience } from "@/lib/measurement-audience";
import { FORMER_MEMBER, journeyActions, journeyStatus } from "@/lib/request-journey";
import type { OutcomeClosure, OutcomeException } from "@/lib/request-outcome";
import { journeyOutline } from "@/components/requests/request-timeline-model-outline";

/**
 * #295: the journey as the saved Request and its reader draw it, for the Request page to show until the journey's
 * reads arrive. The roster isn't read here (one query fewer), so the reader counts as active and the Requester's name
 * is the saved creator's; both only size what is held.
 */
export function outlineFor(
  auth: MemberAuth,
  request: Parameters<typeof journeyActions>[0] & {
    outcomeClosure: OutcomeClosure | null;
    exceptionClosure: OutcomeException | null;
    creatorName: string | null;
    createdAt: Date;
    assigneeName: string | null;
    affectedPeople: string | null;
    expectedImpact: unknown;
  },
) {
  const requesterName = request.creatorName || FORMER_MEMBER;
  return journeyOutline({
    journey: journeyStatus(request),
    workStatus: request.status,
    isGuest: auth.role === "guest",
    readOnly: auth.role === "viewer",
    requestedBy: requesterName,
    requestedAt: request.createdAt.toISOString(),
    assigneeName: request.assigneeName,
    audience: agreedAudience(request),
    hasAgreedResult: Boolean(request.expectedImpact),
    noMeasurableImpact: Boolean(request.noMeasurableImpactReason),
    releaseState: request.releaseState,
    closure: request.outcomeClosure ?? request.exceptionClosure,
    actions: journeyActions(
      request,
      { id: auth.userId, role: auth.role, active: true },
      { requesterName, requesterActive: true },
      new Date(),
    ),
  });
}
