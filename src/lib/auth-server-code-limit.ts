/**
 * #540: the per-address code limit Lane's server (auth-server.ts) holds codes to, counted in Better Auth's rate_limit
 * table. Moved from auth-server.ts as written.
 */
import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { and, gt, inArray, sql } from "drizzle-orm";
import { db, rateLimit } from "@/db";

/** An address as Lane looks it up and counts it: Better Auth keeps every address lower-cased. */
export const normalEmail = (email: string) => email.trim().toLowerCase();

/** #344: at most 3 codes to one address in any 10 minutes, whatever the IP and whichever code. */
export const CODE_LIMIT = 3;
export const CODE_WINDOW_SECONDS = 10 * 60;
const CODE_COUNTER_PREFIX = "lane-codes:";

/**
 * The counter lives in Better Auth's rate_limit table, keyed by a SHA-256 of the lower-cased address and never the
 * address: one row per send (`lane-codes:<hash>:<slot>`, 3 slots), each holding when it was sent. A slot older than
 * 10 minutes is free again, so the limit holds over any 10 minutes, not fixed blocks of them.
 */
function codeCounter(email: string) {
  const hash = createHash("sha256").update(normalEmail(email)).digest("hex");
  return {
    lock: CODE_COUNTER_PREFIX + hash,
    keys: Array.from({ length: CODE_LIMIT }, (_, slot) => `${CODE_COUNTER_PREFIX}${hash}:${slot}`),
  };
}

/** The first of the address's slots not used in the last 10 minutes, if any. */
async function freeCodeSlot(
  reader: Pick<typeof db, "select">,
  keys: string[],
  now: number,
): Promise<string | undefined> {
  const taken = await reader
    .select({ key: rateLimit.key })
    .from(rateLimit)
    .where(and(inArray(rateLimit.key, keys), gt(rateLimit.lastRequest, now - CODE_WINDOW_SECONDS * 1000)));
  return keys.find((key) => !taken.some((row) => row.key === key));
}

/** Whether `email` may be sent a code now, without counting one. */
export async function mayGetCode(email: string): Promise<boolean> {
  return Boolean(await freeCodeSlot(db, codeCounter(email).keys, Date.now()));
}

/**
 * Counts one code send to `email`, or answers false when 3 were already sent in the last 10 minutes. A lock on the
 * address keeps two requests from taking the last slot together.
 */
export async function countCodeSend(email: string): Promise<boolean> {
  const { lock, keys } = codeCounter(email);
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${lock}))`);
    const now = Date.now();
    const free = await freeCodeSlot(tx, keys, now);
    if (!free) return false;
    await tx
      .insert(rateLimit)
      .values({ id: randomUUID(), key: free, count: 1, lastRequest: now })
      .onConflictDoUpdate({ target: rateLimit.key, set: { count: 1, lastRequest: now } });
    return true;
  });
}
