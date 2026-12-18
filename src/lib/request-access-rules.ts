import type { WorkspacePermission } from "./auth-guard";
import type { ReleaseState } from "./request-release";
import { requesterOf } from "./request-release-facts";

/** Who may change a Request already loaded from the viewer's workspace, safe in the browser. request-access.ts states
 * the rule for queries. Everyone in the workspace sees every Request (#665, spec #660), so seeing has no rule here. */
type Viewer = { userId: string; role: WorkspacePermission };

/** Its Requester (whoever an Admin handed it over to, else whoever filed it) or an admin changes a Request. A Viewer
 * changes none, not even one they filed before becoming a Viewer (#210). */
export function canChange(viewer: Viewer, request: { createdBy: string; releaseState?: ReleaseState | null }): boolean {
  if (viewer.role === "viewer") return false;
  return viewer.role === "admin" || requesterOf(request) === viewer.userId;
}
