"use server";

import { revalidatePath } from "next/cache";
import { guardActiveMember } from "@/lib/auth-guard";
import type { NotificationChannel } from "@/lib/delivery-preference-rules";
import {
  allActivitySchema,
  allowNotificationsSchema,
  notificationChannelSchema,
} from "@/lib/delivery-preference-schema";
import { saveAllActivity, saveNotificationChannel, saveNotificationsAllowed } from "@/lib/delivery-preferences";
import { slackConnected } from "@/lib/slack-connection";

/**
 * #624 Settings → Notifications (spec #620): one action per change, for the signed-in person in this workspace. Every
 * role has the page: these settings are personal, like saved views, so a Viewer changes nothing shared. The workspace
 * comes from the page; the person and role only from the session.
 */
const NO_ACCESS = "You do not have access to this workspace.";
const SETTINGS_PAGE = "/settings/profile";

export async function allowNotifications(data: { allowed: boolean }, context: { orgId: string }) {
  const parsed = allowNotificationsSchema.safeParse(data);
  if (!parsed.success) return { error: "Switch notifications on or off." };
  const auth = await guardActiveMember(context.orgId, NO_ACCESS);
  if ("error" in auth) return auth;
  await saveNotificationsAllowed(auth, parsed.data.allowed);
  revalidatePath(SETTINGS_PAGE);
  return { success: true };
}

/** Send to. Slack DM only while Slack is connected; a saved Slack DM stays saved if Slack is disconnected later. */
export async function chooseNotificationChannel(data: { channel: NotificationChannel }, context: { orgId: string }) {
  const parsed = notificationChannelSchema.safeParse(data);
  if (!parsed.success) return { error: "Choose Email or Slack DM." };
  const auth = await guardActiveMember(context.orgId, NO_ACCESS);
  if ("error" in auth) return auth;
  if (parsed.data.channel === "slack" && !(await slackConnected(auth.orgId)))
    return { error: "Slack isn’t connected to this workspace. Ask an Admin to connect Slack." };
  await saveNotificationChannel(auth, parsed.data.channel);
  revalidatePath(SETTINGS_PAGE);
  return { success: true };
}

export async function chooseAllActivity(data: { on: boolean }, context: { orgId: string }) {
  const parsed = allActivitySchema.safeParse(data);
  if (!parsed.success) return { error: "Switch All activity on or off." };
  const auth = await guardActiveMember(context.orgId, NO_ACCESS);
  if ("error" in auth) return auth;
  await saveAllActivity(auth, parsed.data.on);
  revalidatePath(SETTINGS_PAGE);
  return { success: true };
}
