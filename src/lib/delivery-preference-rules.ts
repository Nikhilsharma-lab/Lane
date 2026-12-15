/**
 * #206/#207, Settings → Notifications (#624): the notification settings' words and defaults, client-safe. Where is
 * Email (the default, no saved row), Slack DM (a choice only while an Admin has Slack connected; the server checks
 * that) or Off. The actions' schemas are in delivery-preference-schema.ts, so Settings' browser code carries no
 * form-checking library (#266).
 */
import type { WorkspacePermission } from "./auth-guard";

export const DELIVERY_CHOICES = ["email", "slack", "off"] as const;
export type DeliveryChoice = (typeof DELIVERY_CHOICES)[number];
export const DEFAULT_DELIVERY_CHOICE: DeliveryChoice = "email";

/** Send to's choices: where notifications go while they're allowed, and where turning them back on returns. */
export const NOTIFICATION_CHANNELS = ["email", "slack"] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

/** All activity starts off, except for Guests, so they hear about their own submissions (spec #620). */
export const allActivityByDefault = (role: WorkspacePermission) => role === "guest";

/** What the page shows a saved Where as: a saved Slack DM goes by Email while Slack isn't connected. */
export const shownWhere = (where: DeliveryChoice, slackConnected: boolean): DeliveryChoice =>
  where === "slack" && !slackConnected ? "email" : where;

/** Where Settings → Notifications opens from outside Settings: the Inbox, emails and the unsubscribe page. */
export const NOTIFICATION_SETTINGS_HREF = "/settings/profile?section=notifications";

/** Settings' failed-save line, when the server gave no words of its own. */
export const NOTIFICATION_SAVE_FAILED = "Couldn’t save your choice. Try again.";
