"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";

import { Alert } from "@/components/arc/alert/alert";
import Link from "@/components/link";
import { settingsHref } from "@/components/settings/settings-catalog";
import type { UnsubscribeScreen } from "@/lib/unsubscribe";
import { AuthAction } from "../auth-action";
import { AuthFormCard } from "../auth-form-card";
import { AuthShell } from "../auth-shell";
import { createUnsubscribeFlow } from "./unsubscribe-flow";
import styles from "../better-auth/better-auth.module.css";

const STILL_SENDS = "Your Inbox in Lane still shows everything, and sign-in codes and invitations still come by email.";

/**
 * #625 (spec #620, "Unsubscribing"): the page an email's turn-off link opens, in the sign-in screens' frame, signed
 * in or not. It asks first, because mail scanners open every link; the Slack clause shows only while Slack is
 * connected to the workspace.
 */
export function UnsubscribeView({
  opened,
  turnOff,
}: {
  opened: UnsubscribeScreen;
  turnOff: (token: string) => Promise<UnsubscribeScreen>;
}) {
  const [flow] = useState(() => createUnsubscribeFlow(opened, turnOff));
  const { screen, pending, failure } = useSyncExternalStore(flow.subscribe, flow.snapshot, flow.snapshot);
  const settings = settingsHref("notifications");

  const shell = (title: string, description: string, body?: ReactNode) => (
    <AuthShell>
      <AuthFormCard title={title} description={description}>
        {body && <div className={styles.stack}>{body}</div>}
      </AuthFormCard>
    </AuthShell>
  );

  switch (screen.screen) {
    case "confirm":
      return shell(
        `Turn off notifications from ${screen.workspace}?`,
        `Lane will stop emailing ${screen.address} about Requests in ${screen.workspace}${screen.slack ? ", and stop sending you Slack messages about them" : ""}. ${STILL_SENDS}`,
        <>
          {failure && <Alert tone="danger" title={failure} />}
          <AuthAction type="button" loading={pending} onClick={() => void flow.turnOff()}>
            Turn off notifications
          </AuthAction>
          <Link href={settings} className={styles.textLink}>
            Choose what to get instead
          </Link>
        </>,
      );
    case "done":
      return shell(
        `Notifications from ${screen.workspace} are off`,
        `Lane has stopped emailing ${screen.address} about Requests in ${screen.workspace}${screen.slack ? ", and stopped sending you Slack messages about them" : ""}. ${STILL_SENDS}`,
        <Link href={settings} className={styles.textLink}>
          Change this in Settings
        </Link>,
      );
    case "left":
      return shell(`You’re no longer in ${screen.workspace}`, "Lane sends you nothing about its Requests.");
    case "broken":
      return shell("This link doesn’t work", "Sign in to Lane to change your notifications in Settings.");
  }
}
