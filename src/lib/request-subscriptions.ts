import "server-only";
import { and, eq, sql, type AnyColumn, type SQL } from "drizzle-orm";
import { db, requests, requestSubscriptions } from "@/db";
import type { MemberAuth } from "./auth-guard";
import { MENTION_TOKEN_PATTERN, type MentionPerson } from "./comment-mentions";
import { value } from "./notify";
import { seeable } from "./request-access";
import type { RequestTx } from "./request-change-store";
import { WORKSPACE_ROLES } from "./role-rules";

/**
 * Each Request's subscribers (#621, spec #620, approved in #611): the people who get its For-your-information items.
 * The rules live here and in the two database functions this module calls (migrations 0062 and 0065):
 *
 * - **An action subscribes the person it's about**, in the action's own statement or transaction (`subscribe`):
 *   filing (migration 0062's subscribe_filer trigger, reason `filed`, so every way of filing does it), picking up,
 *   being asked to review, commenting, and becoming the Requester by handover. These are the
 *   person's own, so they subscribe again after Unsubscribe. Being mentioned subscribes only someone with no row yet,
 *   so it never undoes Unsubscribe. Other people's activity never touches anyone else's row.
 * - **A Viewer is subscribed by their own comments and by mentions** (#661, spec #660; migration 0065), under the same
 *   rules, and otherwise only by Subscribe (`chooseSubscription`). A Guest is subscribed only on their own submission.
 * - **Subscribers are listed only while they can see the Request** (`subscribers`): Admins, Members and Viewers, and a
 *   Guest on their own submission. A row left by a role change or someone leaving the workspace reaches no one.
 */
export type SubscriptionReason =
  | "filed"
  | "picked_up"
  | "asked_to_review"
  | "commented"
  | "mentioned"
  | "became_requester";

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
  tx: RequestTx,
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

/** Profile row `p`'s name: their full name, or their email when they gave none. */
const personName = sql`coalesce(nullif(trim(p.full_name), ''), p.email)`;

/**
 * Whether member row `m` is an active member, who sees every Request in the workspace (#666, spec #660): a role in
 * Lane's list. A role Lane doesn't know, such as a leftover `guest`, grants nothing.
 */
const activeMember = sql`m.role in (${sql.join(
  WORKSPACE_ROLES.map((role) => sql`${role}`),
  sql`, `,
)})`;

/**
 * Which of `people` can see the Request now, as a text[]: the workspace's active members, for people who aren't
 * subscribers, such as the ones a comment mentions (#623). Anyone else, a made-up id included, drops out.
 */
export function whoCanSee(orgId: SQL | string, requestId: SQL | string, people: string[]): SQL<string[]> {
  return sql<string[]>`array(
    select m.user_id from public.member m
    join public.requests r on r.org_id = m.organization_id and r.id = ${value(requestId)}::uuid
    where m.organization_id = ${value(orgId)}
      and m.user_id in (select jsonb_array_elements_text(${JSON.stringify(people)}::jsonb))
      and ${activeMember}
  )`;
}

/**
 * The current names of the people a comment's body mentions, by id, as a jsonb column for a read of the comment
 * (#623). Only people who can see the comment's Request are named, so any other token shows as text.
 */
export function mentionNames(body: AnyColumn, request: typeof requests = requests): SQL<Record<string, string>> {
  return sql<Record<string, string>>`(
    select coalesce(jsonb_object_agg(m.user_id, ${personName}), '{}'::jsonb)
    from public.member m
    join public.profiles p on p.id = m.user_id
    join public.requests r on r.org_id = m.organization_id and r.id = ${request.id}
    where m.organization_id = ${request.orgId}
      and m.user_id in (select (regexp_matches(${body}, ${MENTION_TOKEN_PATTERN}, 'g'))[1])
      and ${activeMember}
  )`;
}

/**
 * Everyone who can see the Request, by name, for the @ picker (#623): every active member of its workspace (#666), so
 * the picker never offers anyone else's address. Null when `auth` can't see it themselves.
 */
export async function peopleWhoCanSee(auth: MemberAuth, requestId: string): Promise<MentionPerson[] | null> {
  const rows = await db.execute<{ id: string | null; name: string | null }>(sql`
    with r as (
      select ${requests.orgId} as org_id from ${requests}
      where ${and(eq(requests.id, requestId), seeable(auth))}
    )
    select m.user_id as id, ${personName} as name
    from r
    left join public.member m on m.organization_id = r.org_id and ${activeMember}
    left join public.profiles p on p.id = m.user_id
    order by lower(${personName}), m.user_id`);
  if (!rows.length) return null;
  return rows.flatMap((row) => (row.id && row.name ? [{ id: row.id, name: row.name }] : []));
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
