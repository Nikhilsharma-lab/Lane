import type { SharedPanels } from "@/components/settings/settings-command-adapter";
import type { WorkspaceContext } from "@/lib/ensure-workspace";
import { timed } from "@/lib/request-timings";
import { accountPanels } from "./account-panels";
import { billingPanel } from "./billing-panel";
import { notificationsPanel } from "./notifications-panel";
import { slackPanel } from "./slack-panel";
import { workspaceRowsPanel } from "./workspace-rows-panel";

/**
 * The sections every Settings page renders from its own reads: the account (#394), Notifications (#624), Slack
 * (#207), Billing (#213/#214/#216) and the workspace's name and Leave rows (#395). #265: their reads run side by side
 * rather than one after another. `slack`, `checkout` and `googleError` are how a return from Slack, from the payment provider's checkout or from connecting
 * Google went (Settings → Profile only).
 */
export async function sharedPanels(
  workspace: WorkspaceContext,
  returns: { slack?: string; checkout?: string; googleError?: string } = {},
): Promise<SharedPanels> {
  const [account, notifications, slack, billing, workspaceRows] = await Promise.all([
    timed("data", () => accountPanels(workspace, returns.googleError)),
    timed("data", () => notificationsPanel(workspace)),
    timed("data", () => slackPanel(workspace, returns.slack)),
    timed("data", () => billingPanel(workspace, returns.checkout)),
    timed("data", () => workspaceRowsPanel(workspace)),
  ]);
  return { ...account, notifications, slack, billing, ...workspaceRows };
}
