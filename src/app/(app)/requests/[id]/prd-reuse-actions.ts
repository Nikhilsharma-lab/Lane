"use server";
import * as z from "zod";
import { guardCanContribute } from "@/lib/auth-guard";
import { changeOpenPrd } from "@/lib/request-prd-file";
import { copyParentPrdOnto } from "@/lib/request-prd-reuse";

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
  return changeOpenPrd(
    auth,
    requestId,
    "Couldn’t copy the PRD or brief. Try again.",
    async (tx, followUp) => {
      const result = await copyParentPrdOnto(tx, followUp, auth, copied);
      return "error" in result ? result : { replaced: [] };
    },
    copied,
  );
}
