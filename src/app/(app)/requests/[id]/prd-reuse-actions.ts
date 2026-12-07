"use server";
import { revalidatePath } from "next/cache";
import * as z from "zod";
import { db } from "@/db";
import { guardCanContribute } from "@/lib/auth-guard";
import { lockPrdRequest, removeReplacedPrdFiles } from "@/lib/request-prd-file";
import { copyParentPrd as copyInto } from "@/lib/request-prd-reuse";

type ReuseResult = { success: true } | { error: string; sessionExpired?: true };

/**
 * "Use the PRD from ‹parent title›" (#535, decided on #515): copies a Follow-up's immediate parent's PRD onto it. The
 * Follow-up's Requester or an Admin may (`changeable`), whoever filed the parent, only while the Follow-up is Open and
 * has no PRD, and the parent has one. Identity comes from the session; the workspace from the page.
 */
export async function copyParentPrd(requestId: string, context: { orgId: string }): Promise<ReuseResult> {
  if (!z.uuid().safeParse(requestId).success) return { error: "Request unavailable." };
  const auth = await guardCanContribute(context.orgId, "Request unavailable.");
  if ("error" in auth) return auth;
  const copied: string[] = [];
  try {
    const result = await db.transaction(async (tx): Promise<{ error: string } | { copied: true }> => {
      const locked = await lockPrdRequest(tx, requestId, auth);
      if ("error" in locked) return { error: locked.error };
      return copyInto(tx, locked.request, auth, copied);
    });
    if ("error" in result) return result;
  } catch {
    if (copied.length) await removeReplacedPrdFiles(copied);
    return { error: "Couldn’t copy the PRD or brief. Try again." };
  }
  revalidatePath("/");
  revalidatePath(`/requests/${requestId}`);
  return { success: true };
}
