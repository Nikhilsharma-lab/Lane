import "server-only";

import { and, eq, gte, inArray, isNull, notExists, or, sql } from "drizzle-orm";

import { comments, db, deliveryLog, deliveryPreferences, member, notifications, profiles, requests } from "@/db";
import type { MemberAuth, WorkspacePermission } from "./auth-guard";
import { loadNeedsYou } from "./data/inbox";
import { forYourInformationRows, notificationVisibility } from "./data/notifications";
import { savedSettingsColumns, settingsOf, type NotificationSettings } from "./delivery-preferences";
import { needsYouDigestItem, storedDigestItem, type DigestItem, type StoredDigestItem } from "./email-digest";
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
export type DeliveryPerson = NotificationSettings & {
  userId: string;
  email: string;
  role: WorkspacePermission;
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
      ...savedSettingsColumns(),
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
    return [{ ...settingsOf(row, role, row.joined), userId: row.userId, email: row.email.toLowerCase(), role }];
  });
}

/** The For-your-information kinds All activity adds. Mentions always go; invite accepted never does. */
const ACTIVITY_KINDS = FOR_YOUR_INFORMATION_KINDS.filter((kind) => kind !== "mentioned" && kind !== "invite_accepted");

/** The stored kinds that can leave Lane: mentions, and what All activity adds. */
const LEAVING_KINDS: ReadonlySet<string> = new Set(["mentioned", ...ACTIVITY_KINDS]);
const leaves = (type: string): type is StoredDigestItem["type"] => LEAVING_KINDS.has(type);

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
    // A comment's or a mention's item holds the comment's id as its detail (addComment).
    .leftJoin(
      comments,
      and(
        inArray(notifications.type, ["comment_added", "mentioned"]),
        eq(comments.requestId, notifications.requestId),
        eq(sql`${comments.id}::text`, notifications.detail),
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
  // The query reads only the kinds that leave Lane; the check says so to the types.
  return rows.flatMap((row) =>
    leaves(row.type)
      ? [
          storedDigestItem({
            ...row,
            type: row.type,
            comment: row.commentBody === null ? null : { body: row.commentBody, names: row.mentionNames ?? {} },
          }),
        ]
      : [],
  );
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
