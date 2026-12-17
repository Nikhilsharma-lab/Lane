import type { WorkspacePermission } from "./auth-guard";
import type { ReleaseState } from "./request-release";
import { requesterOf } from "./request-release-facts";

/** The two access rules for a Request already loaded from the viewer's
 * workspace, safe in the browser. request-access.ts states them for queries. */
type Viewer = { userId: string; role: WorkspacePermission };

/** Every active member, a Viewer included, sees every Request in their workspace (#665, spec #660). */
export function canSee(_viewer: Viewer, _request: { createdBy: string }): boolean {
  return true;
}

/** Its Requester (whoever an Admin handed it over to, else whoever filed it) or an admin changes a Request. A Viewer
 * changes none, not even one they filed before becoming a Viewer (#210). */
export function canChange(viewer: Viewer, request: { createdBy: string; releaseState?: ReleaseState | null }): boolean {
  if (viewer.role === "viewer") return false;
  return viewer.role === "admin" || requesterOf(request) === viewer.userId;
}
