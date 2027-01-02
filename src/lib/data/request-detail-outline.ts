import "server-only";

import type { MemberAuth } from "@/lib/auth-guard";
import { FORMER_MEMBER, journeyActions, journeyStatus } from "@/lib/request-journey";
import { stepActions } from "@/components/requests/request-timeline-model-step-actions";
import type { StepOutline } from "@/components/requests/request-timeline-model";

/**
 * #295, #721: the reader's step actions as the saved Request and its reader draw them, for the Activity section to hold
 * at their size until the journey's reads arrive. The roster isn't read here (one query fewer), so the reader counts as
 * active; that only sizes what is held. Reopen needs the reader's clock, so it isn't held.
 */
export function outlineFor(
  auth: MemberAuth,
  request: Parameters<typeof journeyActions>[0] & { creatorName: string | null; expectedImpact: unknown },
): StepOutline {
  return stepActions(
    {
      readOnly: auth.role === "viewer",
      hasAgreedResult: Boolean(request.expectedImpact),
      noMeasurableImpact: Boolean(request.noMeasurableImpactReason),
      actions: journeyActions(
        request,
        { id: auth.userId, role: auth.role, active: true },
        { requesterName: request.creatorName || FORMER_MEMBER, requesterActive: true },
        new Date(),
      ),
    },
    journeyStatus(request).status,
  );
}
