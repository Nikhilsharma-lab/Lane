import "server-only";
import { sql, type SQL } from "drizzle-orm";
import type { notificationTypeEnum } from "@/db/schema/notifications";
import type { RequestTx } from "./request-change-store";

export type NotificationType = (typeof notificationTypeEnum.enumValues)[number];

/** A value or a column reference, as a piece of SQL: what notify's and the subscription functions' arguments take. */
export const value = (item: SQL | string) => (typeof item === "string" ? sql`${item}` : item);

/**
 * A call to public.notify (migration 0032), the one writer of in-app
 * notifications, for use inside the statement or transaction that makes the
 * change. Pass column references (sql`r.created_by`) or values, or one text[]
 * expression such as a Request's subscribers (request-subscriptions.ts). It never
 * notifies the actor, a missing recipient, anyone twice, or anyone without a
 * profile, and evaluates to how many it wrote.
 */
export function notify(
  recipients: (SQL | string)[] | SQL<string[]>,
  orgId: SQL | string,
  kind: NotificationType,
  requestId: SQL | string,
  actorId: string,
  detail?: SQL | string | null,
): SQL<number> {
  const list = Array.isArray(recipients) ? sql`array[${sql.join(recipients.map(value), sql`, `)}]` : recipients;
  return sql<number>`public.notify(${list}::text[], ${value(orgId)}, ${kind}::notification_type, ${value(requestId)}, ${actorId}, ${detail ? value(detail) : null})`;
}

/** Writes one event's items about `request` inside the action's transaction (#622). */
export async function notifyIn(
  tx: RequestTx,
  recipients: string[] | SQL<string[]>,
  request: { id: string; orgId: string },
  kind: NotificationType,
  actorId: string,
  detail?: string | null,
) {
  await tx.execute(sql`select ${notify(recipients, request.orgId, kind, request.id, actorId, detail)}`);
}
