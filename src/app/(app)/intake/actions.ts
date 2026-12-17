"use server";
import { changeable } from "@/lib/request-access";
import { canUseLabels } from "@/lib/label-access";
import { sourceRequestType } from "@/lib/request-labels";

import type { OverviewRequest } from "@/lib/request-overview";

import * as z from "zod";
import { requestEditSourceSchema } from "@/lib/request-edit";
import { and, eq } from "drizzle-orm";

import { db, requests, requestAgreements } from "@/db";
import { triageRequest, type TriageFailureKind, type TriageResult } from "@/lib/ai/triage";
import { canUseProject } from "@/lib/project-access";
import type { RequestType } from "@/lib/request-properties";
import { TEXT_KEPT } from "@/lib/failure-messages";
import { guardCanContribute } from "@/lib/auth-guard";
import { checkAiRateLimit } from "@/lib/rate-limit";
import {
  newRequestSchemaFor,
  sourceFieldOf,
  storedContext,
  type RequestInput,
  type RequestSourceField,
} from "@/lib/request-schema";
import { impactColumnsOf, impactStateOfChoice } from "@/lib/request-impact";
import { framingShape, savedFraming } from "@/lib/request-framing";
import { createTriageToken, verifyTriageToken } from "@/lib/triage-token";
import type { RequestTx } from "@/lib/request-change-store";
import { notifyReviewers } from "@/lib/request-reviewers";
import { subscribeAll } from "@/lib/request-subscriptions";
import { notifyIn, workspaceAdmins } from "@/lib/notify";
import { deliverAfterResponse } from "@/lib/inbox-delivery";
import { checkPredictionMetrics } from "@/lib/metrics-library-predictions";
import { newRequestBlock } from "@/lib/billing";
import { billingEnforced } from "@/lib/feature-switches";
import { reviewersForNewRequest, revalidateSavedRequest, savedListRow } from "./intake-save-helpers";
import { UNCLEAR_BODY, UNCLEAR_TITLE } from "./gate-failure";

export type IntakeFailureCode =
  | "validation"
  | "session_expired"
  | "rate_limited"
  | "timeout"
  | "network"
  | "provider"
  | "malformed"
  | "review_expired"
  | "save_failed"
  /** #213: the Free Requests are used (or the plan lapsed) and an Admin needs to pay. */
  | "billing_blocked"
  /** 2026-12-12: the gate refused text no reasonable reader could understand; the requester edits and reviews again. */
  | "unclear";

export type IntakeFailure = {
  code: IntakeFailureCode;
  message: string;
  field?: RequestSourceField | "editedProblemText" | "reviewers";
  retryAfterSeconds?: number;
};

export type TriageResponse =
  | { success: true; triage: TriageResult; token: string }
  | { success: false; error: IntakeFailure };

export type SaveResponse =
  | { success: true; requestId: string; created?: OverviewRequest }
  | { success: false; error: IntakeFailure };

// Plan item 2.3: every way the AI review can fail to finish reads the same,
// because the next step is the same. A provider 429 is the provider's limit,
// so it answers "provider": "rate_limited" means Lane's own limiter only.
const REVIEW_UNAVAILABLE = `Lane’s AI can’t check this right now. Try again in a minute. ${TEXT_KEPT}`;
const TRIAGE_FAILURES: Record<TriageFailureKind, IntakeFailure> = {
  timeout: { code: "timeout", message: REVIEW_UNAVAILABLE },
  rate_limited: { code: "provider", message: REVIEW_UNAVAILABLE },
  malformed: { code: "malformed", message: REVIEW_UNAVAILABLE },
  network: { code: "network", message: REVIEW_UNAVAILABLE },
  provider: { code: "provider", message: REVIEW_UNAVAILABLE },
};
/** The gate's answer to text nobody could read: refused at the description, with nothing signed. */
const UNCLEAR: IntakeFailure = { code: "unclear", field: "description", message: `${UNCLEAR_TITLE}. ${UNCLEAR_BODY}` };

/** Only the initial guard's explicit expiry marker becomes this. */
function sessionFailure(): IntakeFailure {
  return { code: "session_expired", message: `Your session ended. ${TEXT_KEPT}` };
}

export async function runTriage(
  formData: {
    expectedImpact?: RequestInput["expectedImpact"];
    projectId?: string | null;
    requestType?: RequestType | null;
    labelKeys?: string[];
    priority?: RequestInput["priority"];
    title: string;
    description: string;
    affectedPeople?: string;
    desiredChange?: string;
    observedEvidence?: string;
    uncertainty?: string;
    usefulLink?: string;
  },
  context: { orgId: string },
  existingRequestId?: string,
): Promise<TriageResponse> {
  const auth = await guardCanContribute(context.orgId, "You do not have access to this workspace.");
  if ("error" in auth)
    return {
      success: false,
      error: auth.sessionExpired ? sessionFailure() : { code: "validation", message: auth.error },
    };

  // #213: a workspace that needs to pay hears so before writing anything more or spending a review. A Guest's
  // submission isn't a new Request until a Member takes it on, so a Guest can still file.
  if (existingRequestId === undefined && auth.role !== "guest") {
    try {
      const block = await newRequestBlock(auth);
      if (block) return { success: false, error: { code: "billing_blocked", message: block } };
    } catch (error) {
      console.error("[intake] Free Requests check failed:", error);
      return {
        success: false,
        error: { code: "network", message: "Lane couldn’t check this workspace’s Free Requests. Try again." },
      };
    }
  }

  // The Request's saved prediction when editing: the definitions it already names may stay (#198).
  let storedImpact: unknown = null;
  if (existingRequestId !== undefined) {
    if (!z.uuid().safeParse(existingRequestId).success)
      return { success: false, error: { code: "validation", message: "This Request can’t be found." } };
    try {
      const [owned] = await db
        .select({ id: requests.id, expectedImpact: requests.expectedImpact })
        .from(requests)
        .where(and(eq(requests.id, existingRequestId), changeable(auth), eq(requests.status, "open")))
        .limit(1);
      if (!owned)
        return {
          success: false,
          error: { code: "validation", message: "Only the Requester or an Admin can edit an Open Request." },
        };
      storedImpact = owned.expectedImpact;
    } catch {
      return { success: false, error: { code: "network", message: `Couldn’t check this Request. ${TEXT_KEPT}` } };
    }
  }
  // A Guest files without a prediction (#212); a Member who takes it on writes it.
  const parsed = (existingRequestId ? requestEditSourceSchema : newRequestSchemaFor(auth.role === "guest")).safeParse(
    formData,
  );
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = sourceFieldOf(issue.path);

    return {
      success: false,
      error: {
        code: "validation",
        message: issue.message,
        field,
      },
    };
  }

  try {
    if (!(await canUseLabels(parsed.data.labelKeys, auth.orgId, parsed.data.projectId ?? null)))
      return {
        success: false,
        error: {
          code: "validation",
          field: "requestType",
          message:
            "A selected label belongs to a different Project or is unavailable. Remove it or restore its Project.",
        },
      };
    if (!(await canUseProject(parsed.data.projectId, auth))) {
      return {
        success: false,
        error: {
          code: "validation",
          field: "projectId",
          message: "This Project is unavailable. Choose another Project or clear the selection.",
        },
      };
    }
  } catch (error) {
    console.error("[intake] Project validation failed:", error);
    return {
      success: false,
      error: { code: "network", field: "projectId", message: "Lane couldn’t check this Project. Try again." },
    };
  }
  // Every metric comes from this workspace's Metrics library, checked before any review is spent (#198).
  // A Guest's Request has no prediction to check (#212).
  let reviewed: RequestInput & z.output<typeof requestEditSourceSchema> = { expectedImpact: null, ...parsed.data };
  if (reviewed.expectedImpact?.kind === "measurement") {
    try {
      const checked = await checkPredictionMetrics(auth, reviewed.expectedImpact, storedImpact);
      if ("error" in checked)
        return { success: false, error: { code: "validation", field: "expectedImpact", message: checked.error } };
      reviewed = { ...reviewed, expectedImpact: checked.impact as typeof reviewed.expectedImpact };
    } catch (error) {
      console.error("[intake] Metrics library check failed:", error);
      return {
        success: false,
        error: { code: "network", field: "expectedImpact", message: "Lane couldn’t check the metrics. Try again." },
      };
    }
  }

  const rateCheck = await checkAiRateLimit(auth.userId);
  if (!rateCheck.allowed) {
    if (rateCheck.reason === "unavailable") {
      return { success: false, error: TRIAGE_FAILURES.network };
    }
    const retryAfterSeconds = Math.max(1, Math.ceil(rateCheck.retryAfterMs / 1000));
    return {
      success: false,
      error: {
        code: "rate_limited",
        message: `You’ve reached the review limit. Try again in ${retryAfterSeconds} seconds.`,
        retryAfterSeconds,
      },
    };
  }

  const outcome = await triageRequest({
    title: reviewed.title,
    description: reviewed.description,
  });
  if (!outcome.ok) {
    if (outcome.kind === "unclear") return { success: false, error: UNCLEAR };
    console.error("[intake] triage failed:", { kind: outcome.kind, statusCode: outcome.status, error: outcome.error });
    return { success: false, error: TRIAGE_FAILURES[outcome.kind] };
  }
  try {
    const token = createTriageToken(
      reviewed,
      outcome.triage,
      {
        orgId: auth.orgId,
        userId: auth.userId,
      },
      existingRequestId,
    );
    return { success: true, triage: outcome.triage, token };
  } catch (error) {
    // Signing failed (a missing secret): the review can't finish, as for a provider failure.
    console.error("[intake] triage token failed:", error);
    return { success: false, error: TRIAGE_FAILURES.provider };
  }
}

export async function saveRequest(
  data: { token: string; editedProblemText: string | null },
  context: { orgId: string },
  reviewerInput?: unknown,
): Promise<SaveResponse> {
  const auth = await guardCanContribute(context.orgId, "You do not have access to this workspace.");
  if ("error" in auth)
    return {
      success: false,
      error: auth.sessionExpired ? sessionFailure() : { code: "validation", message: auth.error },
    };

  const guest = auth.role === "guest";
  const verification = verifyTriageToken(data.token, {
    orgId: auth.orgId,
    userId: auth.userId,
    withoutPrediction: guest,
  });
  if (!verification.valid) {
    if (verification.reason === "impact_required") {
      return {
        success: false,
        error: {
          code: "validation",
          field: "expectedImpact",
          message: "Set the goal, then review this Request again before creating it.",
        },
      };
    }
    return {
      success: false,
      error: {
        code: "review_expired",
        message: `This check is more than 10 minutes old. Review again to create the Request. ${TEXT_KEPT}`,
      },
    };
  }

  let payload = verification.payload;
  // The classification and suggested change come from the signed review; only
  // the problem to solve is the person's own words.
  const saved = savedFraming(
    framingShape(payload.classification),
    {
      reframedProblem: data.editedProblemText,
      extractedSolution: payload.extractedSolution,
    },
    "Describe the problem before creating this Request.",
  );
  if (!saved.ok) {
    return {
      success: false,
      error: { code: "validation", message: saved.message, field: "editedProblemText" },
    };
  }
  const { reframedProblem, extractedSolution } = saved.framing;

  const review = await reviewersForNewRequest(reviewerInput, auth);
  if ("code" in review) return { success: false, error: review };

  try {
    if (!(await canUseLabels(payload.labelKeys, auth.orgId, payload.projectId ?? null)))
      return {
        success: false,
        error: {
          code: "validation",
          field: "requestType",
          message:
            "A selected label belongs to a different Project or is unavailable. Remove it or restore its Project.",
        },
      };
    if (!(await canUseProject(payload.projectId, auth))) {
      return {
        success: false,
        error: {
          code: "validation",
          field: "projectId",
          message:
            "This Project is unavailable. Return to your Request and choose another Project or clear the selection.",
        },
      };
    }
    // A definition archived (or moved) since the review can't be newly picked (#198).
    if (payload.expectedImpact?.kind === "measurement") {
      const checked = await checkPredictionMetrics(auth, payload.expectedImpact);
      if ("error" in checked)
        return { success: false, error: { code: "validation", field: "expectedImpact", message: checked.error } };
      payload = { ...payload, expectedImpact: checked.impact as typeof payload.expectedImpact };
    }
    const insertRequest = (exec: typeof db | RequestTx) =>
      exec
        .insert(requests)
        .values({
          id: payload.requestId,
          orgId: auth.orgId,
          projectId: payload.projectId,
          requestType: sourceRequestType(payload),
          labelKeys: payload.labelKeys,
          priority: payload.priority,
          // The choice is saved as its reason; a measured plan is saved as before (#153).
          ...impactColumnsOf(impactStateOfChoice(payload.expectedImpact)),
          title: payload.title,
          description: payload.description,
          ...storedContext(payload),
          prdUrl: payload.prdUrl || null,
          classification: payload.classification,
          reframedProblem,
          extractedSolution,
          status: "open",
          assignedTo: null,
          createdBy: auth.userId,
          // #212: a Guest's Request waits as a Guest submission until a Member takes it on.
          guestSubmission: guest,
        })
        .onConflictDoNothing({ target: requests.id })
        .returning({ id: requests.id, requestNumber: requests.requestNumber, createdAt: requests.createdAt });
    // Reviewers and their notifications are written with the Request or not at all.
    // A retried save finds the Request already there and adds nobody twice.
    // While billing is enforced the Free Requests check shares the transaction; otherwise nothing is checked and a
    // Member's Request with no Reviewers is one insert. A Guest submission tells every Admin it is waiting (#622),
    // in the same transaction.
    const checked = !guest && billingEnforced();
    const outcome =
      !checked && !review.reviewers.length && !guest
        ? { rows: await insertRequest(db), block: null }
        : await db.transaction(
            async (tx): Promise<{ rows: Awaited<ReturnType<typeof insertRequest>>; block: string | null }> => {
              // #213: the check that counts, under the workspace lock that numbers new Requests. A retried save of a
              // Request already created goes on to find it below.
              const block = checked ? await newRequestBlock(auth, tx) : null;
              if (block) {
                const [already] = await tx
                  .select({ id: requests.id })
                  .from(requests)
                  .where(
                    and(
                      eq(requests.id, payload.requestId),
                      eq(requests.orgId, auth.orgId),
                      eq(requests.createdBy, auth.userId),
                    ),
                  );
                return { rows: [], block: already ? null : block };
              }
              const rows = await insertRequest(tx);
              if (rows[0] && guest)
                await notifyIn(
                  tx,
                  workspaceAdmins(auth.orgId),
                  { id: rows[0].id, orgId: auth.orgId },
                  "guest_submitted",
                  auth.userId,
                );
              if (rows[0] && review.reviewers.length) {
                const request = { id: rows[0].id, orgId: auth.orgId };
                await tx
                  .insert(requestAgreements)
                  .values({ orgId: auth.orgId, requestId: request.id, reviewers: review.reviewers });
                await notifyReviewers(tx, request, auth.userId, review.asked);
                // #621: each Reviewer asked is subscribed; filing subscribes the filer (migration 0062's trigger).
                await subscribeAll(
                  tx,
                  "asked_to_review",
                  review.asked.map((item) => item.userId),
                  request,
                );
              }
              return { rows, block: null };
            },
          );
    if (outcome.block) return { success: false, error: { code: "billing_blocked", message: outcome.block } };
    const [created] = outcome.rows;

    if (created) {
      revalidateSavedRequest(created.id);
      // #206, #627: the Reviewers asked on a new Request, and the Admins told of a Guest submission, hear about it by
      // Slack DM after the response.
      if (review.reviewers.length || guest) deliverAfterResponse({ orgId: auth.orgId, requestIds: [created.id] });
      return { success: true, requestId: created.id, created: savedListRow(created, payload, reframedProblem) };
    }

    const [existing] = await db
      .select({ id: requests.id, requestNumber: requests.requestNumber, createdAt: requests.createdAt })
      .from(requests)
      .where(
        and(eq(requests.id, payload.requestId), eq(requests.orgId, auth.orgId), eq(requests.createdBy, auth.userId)),
      )
      .limit(1);

    if (existing) {
      revalidateSavedRequest(existing.id);
      return { success: true, requestId: existing.id, created: savedListRow(existing, payload, reframedProblem) };
    }

    return {
      success: false,
      error: {
        code: "save_failed",
        message: `Your Request couldn’t be created. ${TEXT_KEPT} Try again.`,
      },
    };
  } catch (error) {
    console.error("[intake] save failed:", error);
    return {
      success: false,
      error: {
        code: "save_failed",
        message: `Your Request couldn’t be created. ${TEXT_KEPT} Try again.`,
      },
    };
  }
}
