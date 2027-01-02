import "server-only";

import { sql } from "drizzle-orm";
import { profiles, requestAgreementEvents, requestAgreements, requests } from "@/db";
import { pickupBlock, type PickupBlock, type PickupFacts } from "@/lib/request-pickup";
import type { Reviewer, ReviewerOutline } from "@/lib/request-reviewer-rules";
import type { ReviewAnswer } from "@/components/requests/request-activity-model";

// The columns and row shaping the Requests list read and the Request page read share (requests.ts).

/** Each saved reviewer's shape, at any status, so the Request page holds their rows while they load (#295): whether
 * they were asked with a note, raised a concern (each a line under the row) and are the reader (who answers on the row). */
export const reviewerOutline = (userId: string) => sql<ReviewerOutline[]>`coalesce((select jsonb_agg(jsonb_build_object(
  'note', coalesce(r->>'note', '') <> '', 'concern', coalesce(r->'decision'->>'kind' = 'concern', false), 'mine', r->'nominee'->>'userId' = ${userId}) order by o)
  from ${requestAgreements}, jsonb_array_elements(${requestAgreements.reviewers}) with ordinality as e(r, o)
  where ${requestAgreements.requestId} = ${requests.id} and ${requestAgreements.orgId} = ${requests.orgId}), '[]'::jsonb)`;

/** #721: once the work is picked up, each saved answer in the order asked, for the Activity stream: whose (the
 * reviewer's current name, else the name they were asked by), which, when and why. None while Open: the Reviewers
 * section shows them then. */
export const reviewAnswers = sql<
  ReviewAnswer[]
>`case when ${requests.status} = 'open' then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object(
  'name', coalesce(p.full_name, e.r->>'displayNameAtSelection'), 'kind', e.r->'decision'->>'kind', 'at', e.r->'decision'->>'at', 'reason', coalesce(e.r->'decision'->>'reason', '')) order by e.o)
  from ${requestAgreements} cross join jsonb_array_elements(${requestAgreements.reviewers}) with ordinality as e(r, o)
  left join ${profiles} p on p.id = e.r->'nominee'->>'userId'
  where ${requestAgreements.requestId} = ${requests.id} and ${requestAgreements.orgId} = ${requests.orgId} and jsonb_typeof(e.r->'decision') = 'object'), '[]'::jsonb) end`;

/** #721: a Follow-up Request's reason, as given when it was created, for the first row of its Activity stream. */
export const followUpReason = sql<
  string | null
>`(select ${requestAgreementEvents.payload}->'input'->>'reason' from ${requestAgreementEvents} where ${requestAgreementEvents.requestId} = ${requests.id} and ${requestAgreementEvents.orgId} = ${requests.orgId} and ${requestAgreementEvents.kind} = 'follow_up_created' limit 1)`;

/** An Open Request's saved reviewers; after pickup nothing is outstanding. */
export const openReviewers = sql<
  Reviewer[] | null
>`case when ${requests.status} = 'open' then (select ${requestAgreements.reviewers} from ${requestAgreements} where ${requestAgreements.requestId} = ${requests.id} and ${requestAgreements.orgId} = ${requests.orgId}) end`;

/** The pickup readiness every surface shows and the server enforces (request-pickup.ts); none once picked up. */
export const pickupBlockedReason = (request: PickupFacts & { status: string }): PickupBlock | null =>
  request.status === "open" ? pickupBlock(request) : null;

/** The saved reviewers stay on the server; screens get the review state. */
export function withoutReviewers<T extends { reviewers: unknown }>({ reviewers, ...rest }: T): Omit<T, "reviewers"> {
  void reviewers;
  return rest;
}
