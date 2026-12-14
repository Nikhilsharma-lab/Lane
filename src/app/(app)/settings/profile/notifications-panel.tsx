import type { ReactNode } from "react";
import { loadWorkspaces } from "@/lib/data/workspaces";
import { readNotificationSettings } from "@/lib/delivery-preferences";
import type { WorkspaceContext } from "@/lib/ensure-workspace";
import { NotificationsBinding } from "./notifications-binding";

/**
 * #624 Settings → Notifications, as every Settings page renders it, for every role: the signed-in person's settings
 * for this workspace (the defaults when nothing is saved), Send to while Slack is connected (#207), and a line naming
 * the workspace for someone in more than one.
 */
export async function notificationsPanel(
  workspace: Pick<WorkspaceContext, "orgId" | "userId" | "email" | "role" | "workspaceName">,
): Promise<ReactNode> {
  const [settings, workspaces] = await Promise.all([
    readNotificationSettings(workspace),
    loadWorkspaces(workspace.userId),
  ]);
  return (
    <NotificationsBinding
      settings={{ where: settings.where, returnChannel: settings.returnChannel, allActivity: settings.allActivity }}
      email={workspace.email ?? ""}
      workspaceName={workspace.workspaceName}
      severalWorkspaces={workspaces.length > 1}
      slackConnected={settings.slackConnected}
      role={workspace.role}
      orgId={workspace.orgId}
    />
  );
}
