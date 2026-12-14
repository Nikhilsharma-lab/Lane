import "server-only";
import { and, eq, sql, type SQL } from "drizzle-orm";
import { db, requests, requestSubscriptions } from "@/db";
import type { MemberAuth } from "./auth-guard";
import { seeable } from "./request-access";

/**
 * Each Request's subscribers (#621, spec #620, approved in #611): the people who get its For-your-information items.
 * The rules live here and in the two database functions this module calls (migration 0062):
 *
 * - **An action subscribes the person it's about**, in the action's own statement or transaction (`subscribe`):
 *   filing and a Guest submission (migration 0062's subscribe_filer trigger, so every way of filing does it),
 *   picking up, being asked to review, commenting, and becoming the Requester by handover or take-on. These are the person's own, so they subscribe again after Unsubscribe. Being mentioned
 *   subscribes only someone with no row yet, so it never undoes Unsubscribe. Other people's activity never touches
 *   anyone else's row.
 * - **Viewers are subscribed only by choice** (`chooseSubscription`), and a Guest only on their own submission.
 * - **Subscribers are listed only while they can see the Request** (`subscribers`): Admins, Members and Viewers, and a
 *   Guest on their own submission. A row left by a role change or someone leaving the workspace reaches no one.
 */
export type SubscriptionReason =
  | "filed"
  | "guest_submitted"
  | "picked_up"
  | "asked_to_review"
  | "commented"
  | "mentioned"
  | "became_requester";

const value = (item: SQL | string) => (typeof item === "string" ? sql`${item}` : item);

/** Subscribes `person` to the Request because of `reason`, as one SQL call for the action's own statement. */
export function subscribe(
  reason: SubscriptionReason,
  person: SQL | string,
  orgId: SQL | string,
  requestId: SQL | string,
): SQL<number> {
  return sql<number>`public.subscribe_to_request(${value(person)}, ${value(orgId)}, ${value(requestId)}::uuid, ${reason}::public.subscription_reason)`;
}

/** Subscribes each of `people` because of `reason`, inside the action's transaction. */
export async function subscribeAll(
  tx: { execute: (query: SQL) => Promise<unknown> },
  reason: SubscriptionReason,
  people: string[],
  request: { id: string; orgId: string },
) {
  for (const person of new Set(people))
    await tx.execute(sql`select ${subscribe(reason, person, request.orgId, request.id)}`);
}

/** The Request's subscribers who can see it now, as a text[] for public.notify. */
export function subscribers(orgId: SQL | string, requestId: SQL | string): SQL<string[]> {
  return sql<string[]>`public.request_subscribers(${value(orgId)}, ${value(requestId)}::uuid)`;
}

/** Whether `auth` is subscribed to the Request, as a boolean column for a read of it. */
export function subscribedColumn(auth: Pick<MemberAuth, "userId">, table: typeof requests = requests): SQL<boolean> {
  return sql<boolean>`exists (select 1 from ${requestSubscriptions} s where s.org_id = ${table.orgId} and s.request_id = ${table.id} and s.user_id = ${auth.userId} and s.state = 'subscribed')`;
}

/**
 * Subscribe or Unsubscribe by choice, for anyone who can see the Request, Viewers included: it's personal, like a saved
 * view, so it changes nothing shared. False when the Request is missing or out of sight.
 */
export async function chooseSubscription(auth: MemberAuth, requestId: string, subscribe: boolean): Promise<boolean> {
  const state = subscribe ? "subscribed" : "unsubscribed";
  const rows = await db.execute<{ request_id: string }>(sql`
    insert into ${requestSubscriptions} (org_id, request_id, user_id, state)
    select ${requests.orgId}, ${requests.id}, ${auth.userId}, ${state}
    from ${requests}
    where ${and(eq(requests.id, requestId), seeable(auth))}
    on conflict (org_id, request_id, user_id) do update set state = excluded.state, updated_at = now()
    returning request_id`);
  return rows.length > 0;
}
