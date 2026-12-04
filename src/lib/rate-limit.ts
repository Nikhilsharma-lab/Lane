import "server-only";
import { and, eq, gt, sql } from "drizzle-orm";
import { db } from "@/db";
import { aiReviewAttempts } from "@/db/schema";

type RateLimitResult =
  | { allowed: true; retryAfterMs: 0 }
  | { allowed: false; reason: "rate_limited" | "unavailable"; retryAfterMs: number };

const LIMIT = 5;
const WINDOW = sql.raw("interval '60 seconds'");
const unavailable: RateLimitResult = { allowed: false, reason: "unavailable", retryAfterMs: 0 };

/**
 * At most 5 AI reviews per person in any 60 seconds, counted in Lane's Postgres (migration 0056). Each person's checks
 * take turns by a transaction-scoped advisory lock, which Supabase's transaction pooler allows, so simultaneous checks
 * can't all see room. A database that can't answer stops the review: the draft stays for a retry.
 */
export async function checkAiRateLimit(userId: string): Promise<RateLimitResult> {
  try {
    return await db.transaction(async (tx): Promise<RateLimitResult> => {
      await tx.execute(sql`set local lock_timeout = '5s'`);
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`lane-ai-review:${userId}`}))`);
      // Everyone's reviews older than the window go, so the table holds only the last minute. Rows another check is
      // already deleting are left to it rather than waited for.
      await tx.execute(sql`
        delete from ${aiReviewAttempts} where ${aiReviewAttempts.id} in (
          select ${aiReviewAttempts.id} from ${aiReviewAttempts}
          where ${aiReviewAttempts.attemptedAt} <= now() - ${WINDOW}
          for update skip locked)`);
      const [window] = await tx
        .select({
          count: sql<number>`count(*)::int`,
          retryAfterMs: sql<number>`coalesce(greatest(0, ceil(extract(epoch from min(${aiReviewAttempts.attemptedAt}) + ${WINDOW} - now()) * 1000)), 0)::int`,
        })
        .from(aiReviewAttempts)
        .where(and(eq(aiReviewAttempts.userId, userId), gt(aiReviewAttempts.attemptedAt, sql`now() - ${WINDOW}`)));
      if (window.count >= LIMIT) return { allowed: false, reason: "rate_limited", retryAfterMs: window.retryAfterMs };
      await tx.insert(aiReviewAttempts).values({ userId });
      return { allowed: true, retryAfterMs: 0 };
    });
  } catch {
    console.error("[rate-limit] Check failed — AI review unavailable");
    return unavailable;
  }
}
