import "server-only";
import { Ratelimit } from "@upstash/ratelimit";
import { BUG_REPORTS_PER_HOUR } from "./bug-report-rules";
import { describeKvError, upstashRedis } from "./upstash";

/**
 * #637 (#606): 5 Bug reports per person per hour, on a sliding window with its own Upstash counter. It fails OPEN, the
 * opposite of `checkAiRateLimit`: a report costs nothing, and an Upstash outage is itself worth reporting, so when
 * Upstash is missing or failing the report sends and the server logs one line.
 *
 * Prepare asks whether there is room (`roomForBugReport`) before anything uploads; File counts the report
 * (`countBugReport`), so a File call made without Prepare still counts.
 */
export type BugReportLimit = { allowed: true } | { allowed: false; retryAfterMs: number };

const TAG = "bug-report-limit";
const allowed: BugReportLimit = { allowed: true };
let ratelimit: Ratelimit | undefined;

/** The limiter, or null while the KV names are missing. Only `say` logs that, so one report logs it once. */
function limiter({ say }: { say: boolean }): Ratelimit | null {
  if (!process.env.KV_REST_API_URL?.trim() || !process.env.KV_REST_API_TOKEN?.trim()) {
    if (say)
      console.error(`[${TAG}] KV_REST_API_URL / KV_REST_API_TOKEN missing — Bug reports send without their limit`);
    return null;
  }
  if (ratelimit) return ratelimit;
  const redis = upstashRedis({ tag: TAG, consequence: "Bug reports send without their limit" });
  if (!redis) return null;
  ratelimit = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(BUG_REPORTS_PER_HOUR, "1 h"),
    prefix: "lane:ratelimit:bug-report",
  });
  return ratelimit;
}

function failedOpen(error: unknown): BugReportLimit {
  console.error(`[${TAG}] Check failed — Bug report sent without its limit (${describeKvError(error)})`);
  return allowed;
}

/** Prepare: is there room for one more report this hour? Counts nothing. */
export async function roomForBugReport(userId: string): Promise<BugReportLimit> {
  try {
    const limit = limiter({ say: true });
    if (!limit) return allowed;
    const { remaining, reset } = await limit.getRemaining(userId);
    return remaining > 0 ? allowed : { allowed: false, retryAfterMs: Math.max(0, reset - Date.now()) };
  } catch (error) {
    return failedOpen(error);
  }
}

/** File: count this report, refusing one past the limit. */
export async function countBugReport(userId: string): Promise<BugReportLimit> {
  try {
    const limit = limiter({ say: false });
    if (!limit) return allowed;
    // A timed-out check answers success, which here is what failing open wants.
    const result = await limit.limit(userId);
    return result.success ? allowed : { allowed: false, retryAfterMs: Math.max(0, result.reset - Date.now()) };
  } catch (error) {
    return failedOpen(error);
  }
}
