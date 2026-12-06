import "server-only";
import { revalidatePath } from "next/cache";

import type { OverviewRequest } from "@/lib/request-overview";
import type { MemberAuth } from "@/lib/auth-guard";
import { reviewerPickRefusal, type Reviewer } from "@/lib/request-reviewer-rules";
import { createReviewersSchema } from "@/lib/request-reviewer-schemas";
import { workspaceRoster } from "@/lib/workspace-roster";
import { RequestChangeError, insist } from "@/lib/request-change-store";
import { appendReviewers, type ReviewNotification } from "@/lib/request-reviewers";
import type { IntakeFailure } from "./actions";

/** The saved Request in the list's row shape, so the composer can show it in the
 * Open group before the revalidated list arrives (plan item 1.5). Names come
 * from the client; the server row replaces this one as soon as it lands. */
export function savedListRow(
  row: { id: string; requestNumber?: number | null; createdAt?: Date | null },
  payload: {
    labelKeys?: string[];
    title: string;
    projectId: string | null;
    requestType: OverviewRequest["requestType"];
    priority: OverviewRequest["priority"];
  },
  reframedProblem: string | null,
): OverviewRequest {
  return {
    id: row.id,
    requestNumber: row.requestNumber ?? undefined,
    title: payload.title,
    reframedProblem,
    status: "open",
    createdAt: (row.createdAt ?? new Date()).toISOString(),
    creatorName: null,
    assigneeName: null,
    assignedTo: null,
    projectId: payload.projectId,
    projectName: null,
    requestType: payload.requestType ?? null,
    labelKeys: payload.labelKeys,
    priority: payload.priority,
  };
}

// The action response then carries the refreshed list and detail, so the
// client does not refresh the router a second time after a successful save.
// A cache refresh failure must not claim the committed Request was lost.
export function revalidateSavedRequest(requestId: string) {
  try {
    revalidatePath("/");
    revalidatePath(`/requests/${requestId}`);
  } catch {
    console.error("[intake] saved Request cache refresh failed");
  }
}

/**
 * Reviewers picked while creating a Request, checked with the same rules as
 * adding them from Request detail. They travel outside the signed review
 * token, so they are validated here on their own. Nothing is written yet.
 */
export async function reviewersForNewRequest(
  input: unknown,
  auth: MemberAuth,
): Promise<{ reviewers: Reviewer[]; asked: ReviewNotification[] } | IntakeFailure> {
  const failure = (message: string): IntakeFailure => ({ code: "validation", field: "reviewers", message });
  const parsed = createReviewersSchema.safeParse(input);
  if (!parsed.success)
    return failure(
      parsed.error.issues.find((issue) => issue.path[0] === "note")?.message ??
        reviewerPickRefusal((input as { nominees?: unknown } | null)?.nominees),
    );
  const { nominees, note } = parsed.data ?? { nominees: [], note: "" };
  if (!nominees.length) return { reviewers: [], asked: [] };
  try {
    insist(auth.role !== "guest", "Guests can’t add reviewers.");
    return await appendReviewers({
      existing: [],
      nominees,
      note,
      auth,
      requesterId: auth.userId,
      roster: await workspaceRoster(auth.orgId),
    });
  } catch (error) {
    if (error instanceof RequestChangeError) return failure(error.message);
    console.error("[intake] reviewer check failed:", error);
    return { code: "network", field: "reviewers", message: "Lane couldn’t check the reviewers. Try again." };
  }
}
