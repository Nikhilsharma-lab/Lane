import "server-only";

import type { MemberAuth } from "@/lib/auth-guard";
import { getWorkspace } from "@/lib/ensure-workspace";
import { loadProjects } from "@/lib/data/projects";
import { loadLabels } from "@/lib/data/labels";
import { loadSavedViews } from "@/lib/data/saved-views";
import { loadWorkspaces } from "@/lib/data/workspaces";
import { countNeedsYou } from "@/lib/data/inbox";
import { canChangeThings, canCreateRequests, membersItemLabel } from "@/lib/role-rules";
import { timed } from "@/lib/request-timings";
import { bugReports } from "@/lib/feature-switches";
import { laneBuild } from "@/lib/bug-report-rules";
import type { WorkspaceFrameProps } from "@/components/shell/workspace-frame";

/**
 * The signed-in frame's reads (the (app) layout's, and since #271 the root not-found's for a signed-in person).
 * Null when the session has no workspace.
 */
export async function loadWorkspaceFrame(
  member: MemberAuth,
): Promise<{ orgId: string; frame: Omit<WorkspaceFrameProps, "children" | "pageAddress"> } | null> {
  // The bell's count (#205: Needs-you items, worked out from Request state;
  // nothing is written) is not awaited here. It streams to the Suspense-wrapped
  // bell, so it never holds up the first byte. A failed count leaves the badge
  // empty, as a failed client fetch did before; it never breaks the shell.
  const needsYouCount = timed("shell", () => countNeedsYou(member)).catch(() => 0);
  // #219: the person's own saved views for the navigation. A failed read leaves the group out; it never breaks the shell.
  // #389: the switcher's list. A failed read leaves the switcher saying so, with Try again.
  // #265: the frame's own reads are the `shell` step of the server timings.
  const [result, projects, labels, savedViews, workspaces] = await Promise.all([
    getWorkspace(),
    timed("shell", () => loadProjects(member)),
    timed("shell", () => loadLabels(member)),
    timed("shell", () => loadSavedViews(member)).catch(() => []),
    timed("shell", () => loadWorkspaces(member.userId)).catch(() => null),
  ]);
  if (!result) return null;
  return {
    orgId: result.orgId,
    frame: {
      orgId: result.orgId,
      userId: result.userId,
      role: result.role,
      membersLabel: membersItemLabel(member.role),
      workspaceName: result.workspaceName,
      fullName: result.fullName,
      email: result.email,
      needsYouCount,
      workspaces,
      savedViews,
      projects,
      labels,
      canCreate: canCreateRequests(member.role),
      canAddReviewers: canChangeThings(member.role),
      withoutPrediction: member.role === "guest",
      // #637: every role reports, only while Bug reports are on; the build is this deployment's short commit.
      bugReport: bugReports().on ? { build: laneBuild() } : null,
    },
  };
}
