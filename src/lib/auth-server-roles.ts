/**
 * #540: Lane's workspace roles as Lane's server (auth-server.ts) gives them to Better Auth, and the role allow-list.
 * Moved from auth-server.ts as written.
 */
import "server-only";
import { APIError } from "better-auth/api";
import { createAccessControl } from "better-auth/plugins/access";
import { AUTH_ERROR_COPY } from "./auth-error-copy";
import { isWorkspacePermission } from "./role-rules";

/**
 * Workspace management only (#369). Request permissions stay in role-rules.ts, the one source for them. The Admin
 * role is also Better Auth's creator role, so every Admin counts as an owner to Better Auth and the last one can't
 * leave; nothing in Lane is called an owner.
 */
export const ac = createAccessControl({
  organization: ["update", "delete"],
  member: ["create", "update", "delete"],
  invitation: ["create", "cancel"],
});
export const roles = {
  admin: ac.newRole({
    organization: ["update"],
    member: ["create", "update", "delete"],
    invitation: ["create", "cancel"],
  }),
  member: ac.newRole({}),
  guest: ac.newRole({}),
  viewer: ac.newRole({}),
};

/**
 * #369's role allow-list: a role must be exactly one of Lane's (WORKSPACE_ROLES), as a string or a one-item list.
 * Anything else, `owner`, a comma list, several roles, an empty or unknown name, gets ROLE_NOT_IN_LANE.
 */
export function refuseRoleNotInLane(role: unknown): void {
  const roles = Array.isArray(role) ? role : [role];
  if (roles.length === 1 && typeof roles[0] === "string" && isWorkspacePermission(roles[0])) return;
  throw APIError.from("BAD_REQUEST", { code: "ROLE_NOT_IN_LANE", message: AUTH_ERROR_COPY.ROLE_NOT_IN_LANE });
}
