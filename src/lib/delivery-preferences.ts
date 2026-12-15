import "server-only";

import { and, eq, sql } from "drizzle-orm";

import { db, deliveryPreferences, member } from "@/db";
import type { MemberAuth, WorkspacePermission, WorkspacePerson } from "./auth-guard";
import {
  allActivityByDefault,
  DEFAULT_DELIVERY_CHOICE,
  type DeliveryChoice,
  type NotificationChannel,
} from "./delivery-preference-rules";
import { slackConnected } from "./slack-connection";

/**
 * #624: one person's notification settings in one workspace, with the defaults filled in (`settingsOf`). Settings
 * shows them and delivery (notification-due-items.ts) sends by them.
 */
export type NotificationSettings = {
  /** Where, as saved: Email, Slack DM or Off. A saved Slack DM goes by Email while Slack isn't connected. */
  where: DeliveryChoice;
  /** Where Allow notifications returns to when it is switched back on. */
  returnChannel: NotificationChannel;
  /** All activity, or only things for you. */
  allActivity: boolean;
  /** When notifications last went on: since joining unless they were turned off and on again. */
  notificationsOnSince: Date;
  /** When All activity last went on: since joining unless it was turned off and on again. */
  allActivityOnSince: Date;
};

/** The saved row's columns for a read; all empty when nothing is saved. */
export const savedSettingsColumns = () => ({
  channel: deliveryPreferences.channel,
  returnChannel: deliveryPreferences.returnChannel,
  allActivity: deliveryPreferences.allActivity,
  notificationsOnSince: deliveryPreferences.notificationsOnSince,
  allActivityOnSince: deliveryPreferences.allActivityOnSince,
});

type SavedSettings = {
  channel: DeliveryChoice | null;
  returnChannel: NotificationChannel | null;
  allActivity: boolean | null;
  notificationsOnSince: Date | null;
  allActivityOnSince: Date | null;
};

const NOTHING_SAVED: SavedSettings = {
  channel: null,
  returnChannel: null,
  allActivity: null,
  notificationsOnSince: null,
  allActivityOnSince: null,
};

/**
 * The defaults, in the one place they are filled in (spec #620): no row is on, by Email, All activity off (on for
 * Guests), each since the person joined.
 */
export function settingsOf(saved: SavedSettings, role: WorkspacePermission, joined: Date): NotificationSettings {
  return {
    where: saved.channel ?? DEFAULT_DELIVERY_CHOICE,
    returnChannel: saved.returnChannel ?? "email",
    allActivity: saved.allActivity ?? allActivityByDefault(role),
    notificationsOnSince: saved.notificationsOnSince ?? joined,
    allActivityOnSince: saved.allActivityOnSince ?? joined,
  };
}

/**
 * #624 (spec #620): a person's notification settings in a workspace, as Settings shows them, and whether Slack is
 * connected (#207), so Slack DM can be chosen. The caller's guard has found their membership.
 */
export async function readNotificationSettings(
  person: MemberAuth,
): Promise<NotificationSettings & { slackConnected: boolean }> {
  const [[row], [membership], connected] = await Promise.all([
    db
      .select(savedSettingsColumns())
      .from(deliveryPreferences)
      .where(and(eq(deliveryPreferences.orgId, person.orgId), eq(deliveryPreferences.userId, person.userId))),
    db
      .select({ joined: member.createdAt })
      .from(member)
      .where(and(eq(member.organizationId, person.orgId), eq(member.userId, person.userId))),
    slackConnected(person.orgId),
  ]);
  // Without a membership row (they left since their guard ran) the times count from now; nothing shows them.
  return {
    ...settingsOf(row ?? NOTHING_SAVED, person.role, membership?.joined ?? new Date()),
    slackConnected: connected,
  };
}

const saved = deliveryPreferences;
/** The "since" time a change to Where gives: now when notifications were Off, otherwise unchanged. */
const turningOn = (now: Date) =>
  sql`case when ${saved.channel} = 'off' then ${now.toISOString()}::timestamptz else ${saved.notificationsOnSince} end`;

/**
 * Allow notifications. Off keeps the channel to return to; on returns to it, dated now if notifications were Off.
 * The caller has already checked who the person is: the session, or an unsubscribe link's signed token (#625).
 */
export async function saveNotificationsAllowed(person: WorkspacePerson, allowed: boolean, now = new Date()) {
  const key = { orgId: person.orgId, userId: person.userId };
  const target = [saved.orgId, saved.userId];
  if (!allowed) {
    await db
      .insert(saved)
      .values({ ...key, channel: "off", updatedAt: now })
      .onConflictDoUpdate({ target, set: { channel: "off", updatedAt: now } });
    return;
  }
  await db
    .insert(saved)
    .values({ ...key, channel: DEFAULT_DELIVERY_CHOICE, updatedAt: now })
    .onConflictDoUpdate({
      target,
      set: { channel: sql`${saved.returnChannel}`, notificationsOnSince: turningOn(now), updatedAt: now },
    });
}

/** Send to: Email or Slack DM, which is also where turning notifications back on returns. */
export async function saveNotificationChannel(person: MemberAuth, channel: NotificationChannel, now = new Date()) {
  await db
    .insert(saved)
    .values({ orgId: person.orgId, userId: person.userId, channel, returnChannel: channel, updatedAt: now })
    .onConflictDoUpdate({
      target: [saved.orgId, saved.userId],
      set: { channel, returnChannel: channel, notificationsOnSince: turningOn(now), updatedAt: now },
    });
}

/** All activity, dated now when it goes from off (saved, or by the role's default) to on. */
export async function saveAllActivity(person: MemberAuth, on: boolean, now = new Date()) {
  const byDefault = allActivityByDefault(person.role);
  await db
    .insert(saved)
    .values({
      orgId: person.orgId,
      userId: person.userId,
      channel: DEFAULT_DELIVERY_CHOICE,
      allActivity: on,
      allActivityOnSince: on && !byDefault ? now : null,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [saved.orgId, saved.userId],
      set: {
        allActivity: on,
        allActivityOnSince: on
          ? sql`case when coalesce(${saved.allActivity}, ${byDefault}) then ${saved.allActivityOnSince} else ${now.toISOString()}::timestamptz end`
          : sql`${saved.allActivityOnSince}`,
        updatedAt: now,
      },
    });
}
