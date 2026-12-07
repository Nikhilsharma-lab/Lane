"use server";
import { revalidatePath } from "next/cache";
import * as z from "zod";
import { db } from "@/db";
import { guardCanContribute } from "@/lib/auth-guard";
import { lockPrdRequest, removeReplacedPrdFiles, setRequestPrd } from "@/lib/request-prd-file";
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
  try {
    const result = await db.transaction(async (tx): Promise<{ error: string } | { replaced: string[] }> => {
      const locked = await lockPrdRequest(tx, requestId, auth);
      if ("error" in locked) return { error: locked.error };
      return {
        replaced: await setRequestPrd(tx, locked.request, { prdUrl: parsed.data || null, prdAttachmentId: null }),
      };
    });
    if ("error" in result) return result;
    if (result.replaced.length) await removeReplacedPrdFiles(result.replaced);
    revalidatePath("/");
    revalidatePath(`/requests/${requestId}`);
    return { success: true };
  } catch {
    return { error: "Couldn’t save the PRD or brief. Try again." };
  }
}
