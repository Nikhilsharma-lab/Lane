"use server";
import { REQUEST_CONTEXT_FIELDS } from "@/lib/request-schema";
import { changeable } from "@/lib/request-access";
import { canUseLabels } from "@/lib/label-access";
import { sourceRequestType } from "@/lib/request-labels";
import { and, eq } from "drizzle-orm";
import * as z from "zod";
import { db, requests } from "@/db";
import { guardCanContribute } from "@/lib/auth-guard";
import { canUseProject } from "@/lib/project-access";
import { requestEditSchema, requestEditSnapshot } from "@/lib/request-edit";
import {
  expectedImpactSchema,
  impactColumnsOf,
  impactStateOf,
  impactStateOfChoice,
  incompleteMeasurementSchema,
  noMeasurableImpactSchema,
} from "@/lib/request-impact";
import { verifyTriageToken } from "@/lib/triage-token";
import { framingShape, savedFraming, storedShape } from "@/lib/request-framing";
import { nameReviewResetActor } from "@/lib/request-reviewers";
import { recordExpectedImpactRevision } from "@/lib/request-impact-history";
import { checkPredictionMetrics } from "@/lib/metrics-library-predictions";
import { isDeepStrictEqual } from "node:util";
import { deliverAfterResponse } from "@/lib/inbox-delivery";
import { removeReplacedPrdFiles, setRequestPrd } from "@/lib/request-prd-file";
import { copyParentPrdOnto } from "@/lib/request-prd-reuse";
const editSchema = z.object({
  snapshot: z.string().max(100000),
  changes: requestEditSchema,
  token: z.string().max(100000).optional(),
});
export async function saveRequestEdits(
  requestId: string,
  input: unknown,
  context: {
    orgId: string;
  },
): Promise<
  | {
      success: true;
    }
  | {
      error: string;
      sessionExpired?: true;
    }
> {
  if (!z.uuid().safeParse(requestId).success) return { error: "Request unavailable." };
  const auth = await guardCanContribute(context.orgId, "Request unavailable.");
  if ("error" in auth) return auth;
  const parsed = editSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { changes, snapshot, token } = parsed.data;
  // A Follow-up's copy of its parent's PRD file, removed again if the save doesn't commit (#535).
  const copied: string[] = [];
  try {
    if (!(await canUseLabels(changes.labelKeys, auth.orgId, changes.projectId ?? null)))
      return {
        error: "A selected label belongs to a different Project or is unavailable. Remove it or restore its Project.",
      };
    if (!(await canUseProject(changes.projectId, auth)))
      return { error: "This Project is unavailable. Choose another Project." };
    const result = await db.transaction(async (tx): Promise<{ error: string } | { replaced: string[] }> => {
      const [stored] = await tx
        .select()
        .from(requests)
        .where(and(eq(requests.id, requestId), changeable(auth)))
        .for("update");
      if (!stored) return { error: "Request unavailable." };
      if (stored.status !== "open")
        return { error: "Only Open Requests can be edited. This Request has already been picked up." };
      if (requestEditSnapshot(stored) !== snapshot)
        return {
          error: "This Request changed while you were editing. Close the editor and reload before trying again.",
        };
      // "No measurable impact" (#153) is saved as its reason with no measured plan; choosing a measured result replaces it.
      const choice = noMeasurableImpactSchema.safeParse(changes.expectedImpact);
      const complete = expectedImpactSchema.safeParse(changes.expectedImpact);
      // A null impact never clears a stored choice: only the choice's own reason can change it.
      const storedImpact = impactStateOf(stored);
      if (!complete.success && !choice.success && storedImpact.kind !== "none")
        return {
          error:
            storedImpact.kind === "operational"
              ? "Keep the reason for No measurable impact, or finish the new goal."
              : "Finish the goal before saving. The goal saved on this Request is unchanged.",
        };
      const partial =
        changes.expectedImpact === null || choice.success
          ? null
          : incompleteMeasurementSchema.safeParse(changes.expectedImpact);
      if (!complete.success && !choice.success && partial && !partial.success)
        return { error: partial.error.issues[0].message };
      // Every metric comes from this workspace's Metrics library; one the Request already saved may stay (#198).
      let plan = complete.success ? complete.data : null;
      if (plan) {
        const checked = await checkPredictionMetrics(auth, plan, stored.expectedImpact);
        if ("error" in checked) return { error: checked.error };
        plan = checked.impact as typeof plan;
      }
      const nextState = choice.success
        ? impactStateOfChoice(choice.data)
        : plan
          ? { kind: "measured" as const, plan }
          : { kind: "none" as const };
      const impactStorage = {
        ...impactColumnsOf(nextState),
        measurementDraft: choice.success || complete.success ? null : partial?.success ? partial.data : null,
      };
      // A changed agreed impact (a measured plan or the choice with its reason) is a new revision, kept with its editor and time.
      const impactChanged = !isDeepStrictEqual(
        impactColumnsOf(storedImpact),
        JSON.parse(JSON.stringify(impactColumnsOf(nextState))),
      );
      // #212: a Guest files without a prediction; the Member who takes it on writes it.
      if (auth.role === "guest" && (impactChanged || impactStorage.measurementDraft !== null))
        return { error: "A Member sets the goal once they take this on." };
      // A changed description needs a fresh review of this Request, which sets the
      // classification and the suggested change; the review was run with the title
      // being saved. Anything else, a title-only change included (#280, B8), keeps the
      // stored judgement; its framing is the person's to reword, never to drop.
      let classification = stored.classification;
      let shape = storedShape(stored);
      let extractedSolution = changes.extractedSolution;
      let missingProblem: string | undefined;
      if (stored.description !== changes.description) {
        const review = token ? verifyTriageToken(token, auth, requestId) : null;
        if (
          !review?.valid ||
          review.payload.title !== changes.title ||
          review.payload.description !== changes.description
        )
          return { error: "Review the changed description before saving." };
        classification = review.payload.classification;
        shape = framingShape(classification);
        extractedSolution = review.payload.extractedSolution;
        missingProblem = "Describe the problem before saving this Request.";
      }
      const saved = savedFraming(
        shape,
        { reframedProblem: changes.reframedProblem, extractedSolution },
        missingProblem,
      );
      if (!saved.ok) return { error: saved.message };
      // Empty controls represent existing nulls; an unrelated edit must
      // not rewrite historical context merely because the form uses strings.
      const preservedContext = Object.fromEntries(
        REQUEST_CONTEXT_FIELDS.filter((key) => stored[key] === null && changes[key] === "").map((key) => [key, null]),
      );
      const { prdUrl, prdFile, prdFromParent, ...content } = changes;
      // #535: a Follow-up's "Use the PRD from ‹parent title›", copied before anything else is written, so a refusal
      // saves nothing.
      if (prdFromParent) {
        const copy = await copyParentPrdOnto(tx, stored, auth, copied);
        if ("error" in copy) return copy;
      }
      // Content edits reset reviews; the notification names this editor.
      await nameReviewResetActor(tx, auth.userId);
      await tx
        .update(requests)
        .set({
          ...content,
          requestType: sourceRequestType(changes),
          ...preservedContext,
          ...impactStorage,
          classification,
          ...saved.framing,
        })
        .where(and(eq(requests.id, requestId), changeable(auth), eq(requests.status, "open")));
      // #532, #533: the PRD rides along. A link replaces a saved file; the saved file stays while the form says the
      // PRD is a file (one chosen here lands after saving), and goes when it doesn't. lock_request_prd keeps it Open-only.
      const replaced = prdFromParent
        ? []
        : await setRequestPrd(tx, stored, {
            prdUrl: prdUrl || null,
            prdAttachmentId: prdFile ? stored.prdAttachmentId : null,
          });
      if (impactChanged && nextState.kind === "measured")
        await recordExpectedImpactRevision(tx, {
          orgId: auth.orgId,
          requestId,
          expectedImpact: nextState.plan,
          authorId: auth.userId,
        });
      else if (impactChanged && nextState.kind === "operational")
        await recordExpectedImpactRevision(tx, {
          orgId: auth.orgId,
          requestId,
          noMeasurableImpactReason: nextState.reason,
          authorId: auth.userId,
        });
      return { replaced };
    });
    // The shared editor closes and announces success before refreshing.
    // Refreshing this route inside the action can remount its editor before
    // the save acknowledgement reaches the client.
    // #206: an edit that reset answers asks those Reviewers again; that ask leaves Lane after the response.
    if ("error" in result) return result;
    deliverAfterResponse({ orgId: auth.orgId, requestIds: [requestId] });
    if (result.replaced.length) await removeReplacedPrdFiles(result.replaced);
    return { success: true };
  } catch {
    if (copied.length) await removeReplacedPrdFiles(copied);
    return { error: "Couldn’t save the Request. Your edits are still here. Try again." };
  }
}
