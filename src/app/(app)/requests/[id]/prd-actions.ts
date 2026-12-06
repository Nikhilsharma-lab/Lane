"use server";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import * as z from "zod";
import { db, requests } from "@/db";
import { guardCanContribute } from "@/lib/auth-guard";
import { changeable } from "@/lib/request-access";
import { journeyStatus } from "@/lib/request-journey";
import { PRD_LOCKED } from "@/lib/request-prd";
import { httpsLinkSchema } from "@/lib/request-schema";

type PrdResult = { success: true } | { error: string; sessionExpired?: true };

/**
 * Sets, replaces or removes (an empty link) a Request's PRD link (#532). The Requester (its creator, or the Member
 * who took a Guest submission on) or an Admin may, only while the Request is Open; a Guest may on their own
 * submission until it is taken on (`changeable`). Identity comes from the session; the workspace from the page.
 * The database's lock_request_prd trigger refuses the same change once the Request leaves Open.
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
    const result = await db.transaction(async (tx): Promise<PrdResult> => {
      const [stored] = await tx
        .select()
        .from(requests)
        .where(and(eq(requests.id, requestId), changeable(auth)))
        .for("update");
      if (!stored) return { error: "Request unavailable." };
      if (journeyStatus(stored).status !== "open") return { error: PRD_LOCKED };
      await tx
        .update(requests)
        .set({ prdUrl: parsed.data || null })
        .where(eq(requests.id, requestId));
      return { success: true };
    });
    if ("success" in result) {
      revalidatePath("/");
      revalidatePath(`/requests/${requestId}`);
    }
    return result;
  } catch {
    return { error: "Couldn’t save the PRD or brief. Try again." };
  }
}
