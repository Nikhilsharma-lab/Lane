"use server";
import * as z from "zod";
import { guardCanContribute } from "@/lib/auth-guard";
import { changeOpenPrd, setRequestPrd } from "@/lib/request-prd-file";
import { httpsLinkSchema } from "@/lib/request-schema";

type PrdResult = { success: true } | { error: string; sessionExpired?: true };

/**
 * Sets, replaces or removes (an empty link) a Request's PRD link (#532). A link replaces a PRD file, which is then
 * removed, and an empty link removes the PRD whichever it is (#533). The Requester (its creator, or the Member who
 * took a Guest submission on) or an Admin may, only while the Request is Open; a Guest may on their own submission
 * until it is taken on (`changeable`). Identity comes from the session; the workspace from the page. The database's
 * lock_request_prd trigger refuses the same change once the Request leaves Open.
 */
export async function setRequestPrdLink(
  requestId: string,
  link: unknown,
  context: { orgId: string },
): Promise<PrdResult> {
  if (!z.uuid().safeParse(requestId).success) return { error: "Request unavailable." };
  const auth = await guardCanContribute(context.orgId, "Request unavailable.");
  if ("error" in auth) return auth;
  const parsed = httpsLinkSchema.safeParse(link);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  return changeOpenPrd(auth, requestId, "Couldn’t save the PRD or brief. Try again.", async (tx, request) => ({
    replaced: await setRequestPrd(tx, request, { prdUrl: parsed.data || null, prdAttachmentId: null }),
  }));
}
