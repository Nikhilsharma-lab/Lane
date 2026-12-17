"use server";

import { revalidatePath } from "next/cache";
import { guardActiveMember } from "@/lib/auth-guard";
import { chooseSubscription } from "@/lib/request-subscriptions";
import { isUuid } from "@/lib/uuid";

const NOT_FOUND = "Request not found.";
const FAILED = "Couldn’t save. Try again.";

export type SubscriptionResult = { success: true; subscribed: boolean } | { error: string; sessionExpired?: true };

/**
 * #621: Subscribe or Unsubscribe on a Request, for anyone who can see it. Subscribing is personal, like a saved
 * view, so every role may, Viewers included (guardActiveMember). The workspace comes from the page; the person only
 * from the session. A Request the person can't see reads as missing.
 */
export async function setRequestSubscription(
  requestId: string,
  subscribed: unknown,
  context: { orgId: string },
): Promise<SubscriptionResult> {
  if (!isUuid(requestId) || typeof subscribed !== "boolean") return { error: NOT_FOUND };
  const auth = await guardActiveMember(context.orgId, NOT_FOUND);
  if ("error" in auth) return auth;
  try {
    if (!(await chooseSubscription(auth, requestId, subscribed))) return { error: NOT_FOUND };
  } catch (error) {
    console.error("[request/subscription] save failed:", error instanceof Error ? error.name : "unknown");
    return { error: FAILED };
  }
  revalidatePath(`/requests/${requestId}`);
  return { success: true, subscribed };
}
