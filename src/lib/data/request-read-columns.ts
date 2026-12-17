import "server-only";

import { sql } from "drizzle-orm";
import { requestAgreements, requests } from "@/db";
import type { GuestSubmissionState, PickupBlock } from "@/lib/guest-submission";
import { pickupBlock, type PickupFacts } from "@/lib/request-pickup";
import type { Reviewer, ReviewerOutline } from "@/lib/request-reviewer-rules";

// The columns and row shaping the Requests list read and the Request page read share (requests.ts).

/** Each saved reviewer's shape, at any status, so the Request page holds their rows while they load (#295): whether
 * they were asked with a note, raised a concern (each a line under the row) and are the reader (who answers on the row). */
export const reviewerOutline = (userId: string) => sql<ReviewerOutline[]>`coalesce((select jsonb_agg(jsonb_build_object(
  'note', coalesce(r->>'note', '') <> '', 'concern', coalesce(r->'decision'->>'kind' = 'concern', false), 'mine', r->'nominee'->>'userId' = ${userId}) order by o)
  from ${requestAgreements}, jsonb_array_elements(${requestAgreements.reviewers}) with ordinality as e(r, o)
  where ${requestAgreements.requestId} = ${requests.id} and ${requestAgreements.orgId} = ${requests.orgId}), '[]'::jsonb)`;

/** An Open Request's saved reviewers; after pickup nothing is outstanding. */
export const openReviewers = sql<
  Reviewer[] | null
>`case when ${requests.status} = 'open' then (select ${requestAgreements.reviewers} from ${requestAgreements} where ${requestAgreements.requestId} = ${requests.id} and ${requestAgreements.orgId} = ${requests.orgId}) end`;

/** #212: a Guest submission still waiting to be taken on, one a Member took on, or not a Guest submission (null). */
export const guestSubmissionState = sql<GuestSubmissionState | null>`case when ${requests.guestSubmission} then case when ${requests.takenOnBy} is null then 'waiting' else 'taken_on' end end`;

/** The pickup readiness every surface shows and the server enforces (request-pickup.ts); none once picked up. */
export const pickupBlockedReason = (request: PickupFacts & { status: string }): PickupBlock | null =>
  request.status === "open" ? pickupBlock(request) : null;

/** The saved reviewers stay on the server; screens get the review state. */
export function withoutReviewers<T extends { reviewers: unknown }>({ reviewers, ...rest }: T): Omit<T, "reviewers"> {
  void reviewers;
  return rest;
}
