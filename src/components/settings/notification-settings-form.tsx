"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { ChevronDown } from "lucide-react";
import { Alert } from "@/components/arc/alert/alert";
import { Button } from "@/components/arc/button/button";
import { Select } from "@/components/arc/select/select";
import { Switch } from "@/components/arc/switch/switch";
import type { WorkspacePermission } from "@/lib/auth-guard";
import { NOTIFICATION_CHANNELS, type NotificationChannel, shownWhere } from "@/lib/delivery-preference-rules";
import {
  createNotificationSettings,
  type NotificationChoices,
  type NotificationRow,
  type NotificationSaves,
} from "./notification-settings-state";
import { usePointerPickFocus } from "./pointer-pick-focus";
import { SettingsGroup, SettingsRow } from "./settings-group";
import styles from "./settings.module.css";

export type NotificationSettingsFormProps = {
  settings: NotificationChoices;
  /** The person's sign-in address, where email goes. */
  email: string;
  workspaceName: string;
  /** In more than one workspace: the page says these settings are this workspace's alone. */
  severalWorkspaces: boolean;
  /** Slack is connected to this workspace, so Send to is offered (#207). */
  slackConnected: boolean;
  /** Viewers and Guests are asked for nothing, so only mentions are things for them. */
  role: WorkspacePermission;
  save: NotificationSaves;
};

const CHANNEL_LABELS: Record<NotificationChannel, string> = { email: "Email", slack: "Slack DM" };
const isChannel = (value: string): value is NotificationChannel =>
  (NOTIFICATION_CHANNELS as readonly string[]).includes(value);

/**
 * #624 Settings → Notifications (spec #620; the Switches shape and copy chosen in #616). Allow notifications (off is
 * Off), Send to while Slack is connected, and All activity, each saved as soon as it changes. A failure puts the
 * control back and says why on its row. Someone who chose Slack DM while Slack isn't connected reads that
 * notifications come by email.
 */
export function NotificationSettingsForm({
  settings,
  email,
  workspaceName,
  severalWorkspaces,
  slackConnected,
  role,
  save,
}: NotificationSettingsFormProps) {
  const [control] = useState(() => createNotificationSettings(settings, save));
  const state = useSyncExternalStore(control.subscribe, control.get, control.get);
  const trigger = useRef<HTMLButtonElement>(null);
  const pick = usePointerPickFocus(trigger);

  const where = shownWhere(state.where, slackConnected);
  const on = where !== "off";
  const byEmail = `By email to ${email || "your sign-in address"}, a few minutes after something happens.`;
  const allowHint = [
    !on && "Lane sends you nothing about Requests, not even when a result is due.",
    on && !slackConnected && byEmail,
    severalWorkspaces && `For ${workspaceName} only. Each workspace you’re in has its own.`,
  ]
    .filter(Boolean)
    .join(" ");
  const allActivityHint = state.allActivity
    ? "Also every comment and change on Requests you’re subscribed to."
    : role === "viewer" || role === "guest"
      ? "Only comments that mention you."
      : "Only things for you, like reviews, Concerns, results due and mentions.";
  const failure = (row: NotificationRow) =>
    state.failed?.row === row ? <Alert role="alert" tone="danger" title={state.failed.message} /> : null;

  return (
    <>
      <SettingsGroup>
        <SettingsRow
          variant="switch"
          label="Allow notifications"
          hint={allowHint || undefined}
          control={
            <Switch
              aria-label="Allow notifications"
              checked={on}
              onCheckedChange={(next) => void control.allow(next)}
            />
          }
        >
          {on && state.where === "slack" && !slackConnected && (
            <p className={styles.note}>
              You chose Slack DM, but Slack isn’t connected to this workspace now, so notifications come by email.
            </p>
          )}
          {failure("allow")}
        </SettingsRow>
        {on && slackConnected && (
          <SettingsRow
            label="Send to"
            hint={where === "slack" ? "A Slack message from Lane, as soon as something happens." : byEmail}
            control={
              <Select
                label="Send to"
                value={where}
                options={NOTIFICATION_CHANNELS.map((value) => ({ value, label: CHANNEL_LABELS[value] }))}
                onContentKeyDown={pick.keyboard}
                onValueChange={(value) => {
                  pick.settle();
                  if (isChannel(value) && value !== where) void control.sendTo(value);
                }}
                trigger={
                  <Button ref={trigger} type="button" variant="secondary" size="sm">
                    {CHANNEL_LABELS[where === "slack" ? "slack" : "email"]}
                    <ChevronDown aria-hidden="true" />
                  </Button>
                }
              />
            }
          >
            {failure("sendTo")}
          </SettingsRow>
        )}
        {on && (
          <SettingsRow
            variant="switch"
            label="All activity"
            hint={allActivityHint}
            control={
              <Switch
                aria-label="All activity"
                checked={state.allActivity}
                onCheckedChange={(next) => void control.allActivity(next)}
              />
            }
          >
            {failure("allActivity")}
          </SettingsRow>
        )}
      </SettingsGroup>
      <p className={styles.note}>Your Inbox always shows everything. Sign-in codes and invitations always send.</p>
    </>
  );
}
