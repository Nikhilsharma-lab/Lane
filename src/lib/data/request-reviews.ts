import "server-only";

import { and, eq } from "drizzle-orm";
import * as z from "zod";
import { db, requestAgreements, requests } from "@/db";
import type { MemberAuth } from "@/lib/auth-guard";
import { canChange, seeable } from "@/lib/request-access";
import { reviewerKey } from "@/lib/request-reviewer-rules";
import { reviewerViews } from "@/lib/request-reviewers";
import { canChangeThings } from "@/lib/role-rules";

/**
 * A Request's reviewers as its page shows them, for a member the caller guarded, or null when the Request isn't one
 * they can see. A failure throws.
 */
export async function readReviewsFor(auth: MemberAuth, requestId: string) {
  if (!z.uuid().safeParse(requestId).success) return null;
  const [request] = await db
    .select()
    .from(requests)
    .where(and(eq(requests.id, requestId), seeable(auth)));
  if (!request) return null;
  const [reviewersRow] = await db
    .select()
    .from(requestAgreements)
    .where(and(eq(requestAgreements.requestId, requestId), eq(requestAgreements.orgId, auth.orgId)));
  const saved = reviewersRow?.reviewers ?? [];
  const open = request.status === "open";
  const reviewers = await reviewerViews(saved, auth, open);
  return {
    requestId,
    revision: request.agreementRevision,
    open,
    canAdd: open && canChangeThings(auth.role),
    /** An Admin can invite someone to the workspace; nobody becomes a Reviewer by invitation. */
    canInvite: open && auth.role === "admin",
    canRemove: open && canChange(auth, request),
    /** People the picker leaves out: the viewer, the requester and anyone already reviewing. */
    unavailable: [
      reviewerKey({ kind: "member", userId: auth.userId }),
      reviewerKey({ kind: "member", userId: request.createdBy }),
      ...saved.map((r) => reviewerKey(r.nominee)),
    ],
    reviewers,
  };
}

export type ReviewsView = NonNullable<Awaited<ReturnType<typeof readReviewsFor>>>;
