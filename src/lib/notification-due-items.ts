import "server-only";

import { and, eq, gte, inArray, isNull, notExists, or, sql } from "drizzle-orm";

import {
  comments,
  db,
  deliveryLog,
  deliveryPreferences,
  member,
  notifications,
  profiles,
  requests,
  type DeliveryChannel,
} from "@/db";
import type { MemberAuth, WorkspacePermission } from "./auth-guard";
import { loadNeedsYou } from "./data/inbox";
import { forYourInformationRows, notificationVisibility } from "./data/notifications";
import { allActivityByDefault } from "./delivery-preference-rules";
import { needsYouDigestItem, storedDigestItem, type DigestItem } from "./email-digest";
import { FOR_YOUR_INFORMATION_KINDS } from "./inbox-read-model";
import { mentionNames } from "./request-subscriptions";
import { laneRole } from "./role-rules";

/**
 * #626 (spec #620, "What can leave Lane"): a person's **due items**, the Inbox items that may leave Lane now. Due means
 * unread, not yet logged as sent, allowed to leave Lane by their settings for the workspace, and about a Request they
 * can still see. Needs-you items come from the Inbox read model (`loadNeedsYou`), so a cleared one is never sent; the
 * rest are their stored For-your-information items.
 * - While notifications are on, things for you go: Needs you (Admins and Members) and mentions (everyone). With All
 *   activity on, the other For-your-information kinds go too, but only ones made after it went on. Invite accepted
 *   never goes. Off sends nothing about Requests, Result due included, and only items made after notifications last
 *   went on ever go.
 * The email digest (inbox-delivery.ts) and Slack DM (#627) both send from here, so they send by the same rules.
 */

/** Someone on the workspace's live roster, in any of the four roles, with their notification settings filled in. */
export type DeliveryPerson = {
  userId: string;
  email: string;
  role: WorkspacePermission;
  /** Where, as saved: Email (no row), Slack DM or Off. */
  where: DeliveryChannel;
  allActivity: boolean;
  /** When notifications last went on; since joining unless they were turned off and on again. */
  notificationsOnSince: Date;
  /** When All activity last went on; since joining unless it was turned off and on again. */
  allActivityOnSince: Date;
};

/**
 * The workspace's people (all four roles) with their settings, or just `only` of them. Someone who left, or holds a
 * role Lane doesn't know, isn't here. No saved row is the defaults: Email, All activity by role, since joining.
 */
export async function deliveryPeople(orgId: string, only?: readonly string[]): Promise<DeliveryPerson[]> {
  if (only && !only.length) return [];
  const rows = await db
    .select({
      userId: member.userId,
      role: member.role,
      joined: member.createdAt,
      email: profiles.email,
      where: deliveryPreferences.channel,
      allActivity: deliveryPreferences.allActivity,
      notificationsOnSince: deliveryPreferences.notificationsOnSince,
      allActivityOnSince: deliveryPreferences.allActivityOnSince,
    })
    .from(member)
    .innerJoin(profiles, eq(profiles.id, member.userId))
    .leftJoin(
      deliveryPreferences,
      and(eq(deliveryPreferences.orgId, member.organizationId), eq(deliveryPreferences.userId, member.userId)),
    )
    .where(and(eq(member.organizationId, orgId), only && inArray(member.userId, [...only])));
  return rows.flatMap((row) => {
    const role = laneRole(row.role);
    if (!role || !row.email) return [];
    return [
      {
        userId: row.userId,
        email: row.email.toLowerCase(),
        role,
        where: row.where ?? "email",
        allActivity: row.allActivity ?? allActivityByDefault(role),
        notificationsOnSince: row.notificationsOnSince ?? row.joined,
        allActivityOnSince: row.allActivityOnSince ?? row.joined,
      },
    ];
  });
}

/** The For-your-information kinds All activity adds. Mentions always go; invite accepted never does. */
const ACTIVITY_KINDS = FOR_YOUR_INFORMATION_KINDS.filter((kind) => kind !== "mentioned" && kind !== "invite_accepted");

const later = (a: Date, b: Date) => (a > b ? a : b);

/** The person's unread stored items their settings let leave Lane, not yet logged, about Requests they see now. */
async function storedDueItems(orgId: string, person: DeliveryPerson, only?: { requestId: string }) {
  const auth: MemberAuth = { userId: person.userId, orgId, role: person.role };
  const rows = await db
    .select({
      id: notifications.id,
      type: notifications.type,
      requestId: requests.id,
      createdAt: notifications.createdAt,
      actorName: profiles.fullName,
      requestTitle: requests.title,
      requestNumber: requests.requestNumber,
      reframedProblem: requests.reframedProblem,
      detail: notifications.detail,
      commentBody: comments.body,
      mentionNames: mentionNames(comments.body),
    })
    .from(notifications)
    .innerJoin(requests, eq(requests.id, notifications.requestId))
    .leftJoin(profiles, eq(profiles.id, notifications.actorId))
    // A comment and the items it made are written in one statement (addComment), so they share its moment.
    .leftJoin(
      comments,
      and(
        inArray(notifications.type, ["comment_added", "mentioned"]),
        eq(comments.requestId, notifications.requestId),
        eq(comments.authorId, notifications.actorId),
        eq(comments.createdAt, notifications.createdAt),
      ),
    )
    .where(
      and(
        notificationVisibility(auth),
        isNull(notifications.readAt),
        forYourInformationRows(),
        or(
          and(eq(notifications.type, "mentioned"), gte(notifications.createdAt, person.notificationsOnSince)),
          person.allActivity
            ? and(
                inArray(notifications.type, ACTIVITY_KINDS),
                gte(notifications.createdAt, later(person.notificationsOnSince, person.allActivityOnSince)),
              )
            : undefined,
        ),
        notExists(
          db
            .select({ id: deliveryLog.id })
            .from(deliveryLog)
            .where(
              and(
                eq(deliveryLog.orgId, notifications.orgId),
                eq(deliveryLog.userId, notifications.userId),
                eq(deliveryLog.itemKey, sql`'fyi:' || ${notifications.id}::text`),
              ),
            ),
        ),
        only && eq(requests.id, only.requestId),
      ),
    );
  // One row per item: should two comments ever share an author and a moment, the item keeps the first.
  const items = new Map<string, DigestItem>();
  for (const row of rows)
    if (!items.has(row.id))
      items.set(
        row.id,
        storedDigestItem({
          ...row,
          comment: row.commentBody === null ? null : { body: row.commentBody, names: row.mentionNames ?? {} },
        }),
      );
  return [...items.values()];
}

/**
 * A person's due items in a workspace at `run.now`: unread, not yet logged as sent, allowed to leave Lane by their
 * settings, about a Request they can see now, and from no earlier than the cut-off (`run.cutoff`; none only for the
 * recording stand-in, inbox-delivery.ts). Optionally narrowed to one Request (an action that just changed it). Shared
 * by the email digest and Slack DM (#627), so both send by the same rules.
 */
export async function dueItems(
  orgId: string,
  person: DeliveryPerson,
  run: { now: Date; cutoff: Date | null },
  only?: { requestId: string },
): Promise<DigestItem[]> {
  if (person.where === "off") return [];
  const auth: MemberAuth = { userId: person.userId, orgId, role: person.role };
  const [needsYou, stored] = await Promise.all([
    loadNeedsYou(auth, run.now, only),
    storedDueItems(orgId, person, only),
  ]);
  const items = [
    ...needsYou.filter((item) => item.since >= person.notificationsOnSince).map(needsYouDigestItem),
    ...stored,
  ].filter((item) => !run.cutoff || item.at >= run.cutoff);
  const needsYouKeys = items.filter((item) => item.needsYou).map((item) => item.key);
  if (!needsYouKeys.length) return items;
  const logged = await db
    .select({ key: deliveryLog.itemKey })
    .from(deliveryLog)
    .where(
      and(
        eq(deliveryLog.orgId, orgId),
        eq(deliveryLog.userId, person.userId),
        inArray(deliveryLog.itemKey, needsYouKeys),
      ),
    );
  const sent = new Set(logged.map((row) => row.key));
  return items.filter((item) => !sent.has(item.key));
}
