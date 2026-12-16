"use server";

import { guardCanContribute } from "@/lib/auth-guard";
import type { MentionPerson } from "@/lib/comment-mentions";
import { peopleWhoCanSee } from "@/lib/request-subscriptions";
import { isUuid } from "@/lib/uuid";

const FAILED = "Couldn’t load people. Try again.";

/**
 * #623: the people the comment box's @ picker offers, for anyone who can comment on the Request (Viewers have no
 * comment box). Everyone who can see it, by name: Admins, Members and Viewers, and the Guest on their own submission.
 * A Request the person can't see answers the same as a failed read.
 */
export async function loadMentionPeople(
  requestId: string,
  context: { orgId: string },
): Promise<{ people: MentionPerson[] } | { error: string; sessionExpired?: true }> {
  if (!isUuid(requestId)) return { error: FAILED };
  const auth = await guardCanContribute(context.orgId, FAILED);
  if ("error" in auth) return auth;
  try {
    const people = await peopleWhoCanSee(auth, requestId);
    return people ? { people } : { error: FAILED };
  } catch (error) {
    console.error("[request/mentions] people failed:", error instanceof Error ? error.name : "unknown");
    return { error: FAILED };
  }
}
