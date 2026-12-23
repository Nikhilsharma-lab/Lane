"use server";
import { revalidatePath } from "next/cache";
import * as z from "zod";

import { guardCanChange } from "@/lib/auth-guard";
import { linkRequests, unlinkRequest } from "@/lib/same-problem";

/**
 * #218: Same problem links on a Request page. Admins and Members add and remove them at any status, Closed included;
 * nothing on either Request changes. Viewers read them all and change nothing: guardCanChange refuses them in its own
 * words, and anyone outside the workspace gets Request unavailable.
 * Workspace from the page, identity and role from the session (the shared guards).
 */

const UNAVAILABLE = "Request unavailable.";

const linkSchema = z.object({ requestId: z.uuid(), otherRequestId: z.uuid() });
const unlinkSchema = z.object({ requestId: z.uuid() });

/** Links two Requests as Same problem: their groups join, and two groups combine. */
export async function linkSameProblem(
  data: { requestId: string; otherRequestId: string },
  context: { orgId: string },
): Promise<{ success: true } | { error: string; sessionExpired?: true }> {
  const parsed = linkSchema.safeParse(data);
  if (!parsed.success) return { error: "Choose a Request to link." };
  const auth = await guardCanChange(context.orgId, UNAVAILABLE);
  if ("error" in auth) return auth;
  const result = await linkRequests(auth, parsed.data.requestId, parsed.data.otherRequestId);
  if ("success" in result) revalidatePath("/impact");
  return result;
}

/** Takes one Request out of its Same problem group; the rest stay linked. */
export async function removeSameProblemLink(
  data: { requestId: string },
  context: { orgId: string },
): Promise<{ success: true } | { error: string; sessionExpired?: true }> {
  const parsed = unlinkSchema.safeParse(data);
  if (!parsed.success) return { error: UNAVAILABLE };
  const auth = await guardCanChange(context.orgId, UNAVAILABLE);
  if ("error" in auth) return auth;
  const result = await unlinkRequest(auth, parsed.data.requestId);
  if ("success" in result) revalidatePath("/impact");
  return result;
}
