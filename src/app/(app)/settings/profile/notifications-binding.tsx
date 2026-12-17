"use client";

import {
  NotificationSettingsForm,
  type NotificationSettingsFormProps,
} from "@/components/settings/notification-settings-form";
import { allowNotifications, chooseAllActivity, chooseNotificationChannel } from "./notification-actions";

/** #624: Settings → Notifications with its three actions, each given this page's workspace. */
export function NotificationsBinding({
  orgId,
  ...props
}: Omit<NotificationSettingsFormProps, "save"> & { orgId: string }) {
  return (
    <NotificationSettingsForm
      {...props}
      save={{
        allow: (allowed) => allowNotifications({ allowed }, { orgId }),
        channel: (channel) => chooseNotificationChannel({ channel }, { orgId }),
        allActivity: (on) => chooseAllActivity({ on }, { orgId }),
      }}
    />
  );
}
