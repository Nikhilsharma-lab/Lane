"use server";
import * as z from "zod";
import { guardCanChange } from "@/lib/auth-guard";
import { changeOpenPrd } from "@/lib/request-prd-file";
import { copyParentPrdOnto } from "@/lib/request-prd-reuse";

type ReuseResult = { success: true } | { error: string; sessionExpired?: true };

/**
 * "Use ‹code›’s PRD" (#535, decided on #515; #719): copies the PRD of the Original Request a Follow-up follows up
 * onto it. The Follow-up's Requester or an Admin may (`changeable`), whoever filed the Original Request, only while
 * the Follow-up is Open and has no PRD, and the Original Request has one. Identity comes from the session; the
 * workspace from the page.
 */
export async function copyParentPrd(requestId: string, context: { orgId: string }): Promise<ReuseResult> {
  if (!z.uuid().safeParse(requestId).success) return { error: "Request unavailable." };
  const auth = await guardCanChange(context.orgId, "Request unavailable.");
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
