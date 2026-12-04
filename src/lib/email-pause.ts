import "server-only";
import { db } from "@/db";
import { inboxEmailPause } from "@/db/schema";

// Auth email and Inbox email share one Resend quota. Once Resend refuses a send,
// Inbox email stops until the next 00:00 UTC so it can't use up the sends a code
// or an invitation needs (#333 Q7). Auth email keeps trying whatever this says.
export interface EmailPause {
  pause(now: Date): Promise<void>;
  isPaused(now: Date): Promise<boolean>;
}

function nextUtcMidnight(now: Date): number {
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
}

// One row in Lane's Postgres (migration 0056); its `paused_until` is the pause's end.
export const emailPause: EmailPause = {
  // Never throws: a failed write must not change the caller's result.
  async pause(now: Date): Promise<void> {
    try {
      const pausedUntil = new Date(nextUtcMidnight(now));
      await db
        .insert(inboxEmailPause)
        .values({ pausedUntil })
        .onConflictDoUpdate({ target: inboxEmailPause.id, set: { pausedUntil } });
      console.info("[email-pause] Inbox email is paused for the rest of the UTC day");
    } catch {
      console.error("[email-pause] Write failed — Inbox email pause not recorded");
    }
  },
  // An unreadable pause answers paused: Inbox email holds rather than risk auth email's sends.
  async isPaused(now: Date): Promise<boolean> {
    try {
      const [row] = await db.select({ pausedUntil: inboxEmailPause.pausedUntil }).from(inboxEmailPause).limit(1);
      return row !== undefined && now.getTime() < row.pausedUntil.getTime();
    } catch {
      console.error("[email-pause] Read failed — Inbox email held");
      return true;
    }
  },
};

// For tests of the senders that use the pause: the same shape, held in memory.
export function createInMemoryEmailPause(): EmailPause {
  let endsAt = 0;
  return {
    async pause(now) {
      endsAt = nextUtcMidnight(now);
    },
    async isPaused(now) {
      return now.getTime() < endsAt;
    },
  };
}
