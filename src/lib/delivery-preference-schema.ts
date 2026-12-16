import * as z from "zod";
import { NOTIFICATION_CHANNELS } from "./delivery-preference-rules";

/** #624 Settings → Notifications: each action checks its one setting (delivery-preference-rules.ts). */
export const allowNotificationsSchema = z.object({ allowed: z.boolean() });
export const notificationChannelSchema = z.object({ channel: z.enum(NOTIFICATION_CHANNELS) });
export const allActivitySchema = z.object({ on: z.boolean() });
