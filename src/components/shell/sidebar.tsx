"use client";

import { callAction } from "@/lib/action-call";
import { CHECK_CONNECTION, ShownFailure, thrownMessage } from "@/lib/failure-messages";
import { useMemo } from "react";
import { usePathname } from "next/navigation";
import { useRequestNavigation } from "@/components/requests/request-navigation";
import { useSharedWorkspaceProjects } from "@/components/projects/workspace-projects-provider";
import { createProject, deleteProject } from "@/app/(app)/intake/project-actions";
import { useListViewSnapshot } from "@/components/requests/list-view-state";
import { useWorkspaceLabels } from "@/components/requests/workspace-labels";
import { useShownSavedViews } from "@/components/requests/saved-views-store";
import { InboxBell } from "./inbox-bell";
import { SidebarView } from "./sidebar-view";
import { CommandPaletteHost } from "./command-palette-lazy";
import type { PaletteRole } from "./command-palette-entries";
import { fetchWorkspaceSearch } from "./workspace-search-fetch";
import { useWorkspaceSwitcher } from "./use-workspace-switcher";
import type { OwnWorkspace } from "@/lib/data/workspaces";
import type { SavedView } from "@/lib/saved-view-nav";

const noViews: SavedView[] = [];
const PROJECT_NOT_CREATED = `Couldn’t create the Project. ${CHECK_CONNECTION}`;

export function Sidebar({
  children,
  workspaceName,
  fullName,
  email,
  role,
  membersLabel,
  orgId,
  userId,
  needsYouCount,
  workspaces,
  savedViews,
  pageAddress,
}: {
  children?: React.ReactNode;
  workspaceName: string;
  fullName: string;
  email: string;
  role: PaletteRole;
  membersLabel?: string;
  orgId: string;
  /** The signed-in user: a Pick up from the palette on Request detail names them as Assignee (#106). */
  userId: string;
  /** The (app) layout's unread count, streamed to the bell (plan item 1.8). */
  needsYouCount?: Promise<number>;
  /** #389: the person's workspaces, for the switcher; null when they couldn't be read. */
  workspaces: OwnWorkspace[] | null;
  /** #219: the person's own saved views, for the navigation. */
  savedViews?: SavedView[];
  /** #271: the address the frame treats as current, in place of the browser's. "Page not found" passes its own, so
   * a missing /settings/… or /requests/…/… address still draws the sidebar and marks no item as current. */
  pageAddress?: string;
}) {
  const browserPathname = usePathname();
  const pathname = pageAddress ?? browserPathname;
  const getView = useListViewSnapshot();
  const labels = useWorkspaceLabels();
  const navigation = useRequestNavigation();
  const projectState = useSharedWorkspaceProjects();
  const workspaceSwitcher = useWorkspaceSwitcher(orgId, workspaces);
  const views = useShownSavedViews(savedViews ?? noViews);
  // Plan item 1.16: search reads the GET route, so it never queues behind a mutation.
  const search = useMemo(() => fetchWorkspaceSearch(orgId), [orgId]);
  const projects = projectState.projects;
  const viewer = useMemo(() => ({ id: userId, name: fullName }), [userId, fullName]);

  return (
    <SidebarView
      workspaceName={workspaceName}
      fullName={fullName}
      email={email}
      role={role}
      membersLabel={membersLabel}
      pathname={pathname}
      projects={projectState.projects}
      projectsLoading={projectState.loading}
      projectsError={projectState.error}
      onRetryProjects={() => projectState.reload()}
      onDeleteProject={
        role === "admin" || role === "member"
          ? async (id) => {
              const stillCurrent = navigation.continuation();
              const result = await callAction(() => deleteProject(id, { orgId }));
              if (!result.success) throw new ShownFailure(result.error.message);
              projectState.removeProject(id);
              if (!stillCurrent()) return;
              if (getView?.().project === id) navigation.selectList({ project: "none" });
              for (const label of labels.labels) if (label.projectId === id) labels.remove(label.id);
              labels.reload();
            }
          : undefined
      }
      // #210: a Viewer creates no Projects (the server refuses too), so the sidebar offers no New Project.
      onCreateProject={
        role === "viewer"
          ? undefined
          : async (name) => {
              const stillCurrent = navigation.continuation();
              // #260 (A18): a call that never got an answer shows Lane's words under the field, never "Failed to fetch".
              const result = await callAction(() => createProject({ name }, { orgId })).catch((thrown) => {
                throw new ShownFailure(thrownMessage(thrown, PROJECT_NOT_CREATED));
              });
              if (!result.success) throw new ShownFailure(result.error.message);
              projectState.addProject(result.project);
              if (stillCurrent()) navigation.selectList({ status: "all", project: result.project.id });
              return result.project;
            }
      }
      notifications={<InboxBell orgId={orgId} needsYouCount={needsYouCount} current={pathname === "/inbox"} />}
      palette={<CommandPaletteHost orgId={orgId} role={role} viewer={viewer} projects={projects} pathname={pathname} />}
      // Lane's browser auth client stays out of the first load; offline it can't load, and the menu says sign-out failed.
      onSignOut={async () => {
        const { signOutToSignIn } = await import("@/components/auth/better-auth/sign-out");
        await signOutToSignIn();
      }}
      onSearch={search}
      workspaceSwitcher={workspaceSwitcher}
      savedViews={views}
    >
      {children}
    </SidebarView>
  );
}
