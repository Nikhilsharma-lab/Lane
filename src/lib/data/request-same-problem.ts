import "server-only";

import * as z from "zod";
import type { MemberAuth } from "@/lib/auth-guard";
import { loadIterations } from "@/lib/data/impact";
import type { Iterations } from "@/lib/impact-read-model-iterations";
import { canChangeThings } from "@/lib/role-rules";
import { readSameProblemHistory, sameProblemGroupOf, type SameProblemHistoryLine } from "@/lib/same-problem";

export type SameProblemView = { iterations: Iterations | null; history: SameProblemHistoryLine[]; canChange: boolean };

/**
 * #218: "Iterations of this problem" and the Request's link history, for its page, for a member the caller guarded
 * (every role reads it, #665). Null when the Request isn't one they can see. A failure throws.
 */
export async function readSameProblemFor(auth: MemberAuth, requestId: string): Promise<SameProblemView | null> {
  if (!z.uuid().safeParse(requestId).success) return null;
  const group = await sameProblemGroupOf(auth, requestId);
  if (group === undefined) return null;
  const [iterations, history] = await Promise.all([
    loadIterations(auth, requestId, group, { now: new Date() }),
    readSameProblemHistory(auth, requestId),
  ]);
  return { iterations, history, canChange: canChangeThings(auth.role) };
}
