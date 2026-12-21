/**
 * What each workspace role may do, safe in the browser (#210). The server guards in auth-guard.ts enforce the same
 * rules; screens read these only to hide controls a person can't use.
 *
 * - Admin and Member are paid seats and can change things.
 * - Viewer is free: they read what a Member reads, except Members management, and comment, but change no Request.
 * - Everyone in the workspace reads every Request (#665); request-access states it.
 */

/** Lane's three roles, in the order Settings lists them (#667, spec #660). */
export const WORKSPACE_ROLES = ["admin", "member", "viewer"] as const;
/** A workspace role. Roles come from the membership behind the session; profile labels never grant these. */
export type WorkspacePermission = (typeof WORKSPACE_ROLES)[number];

/** A Lane role, for a value that arrives as a string (a picker's value, a stored role). */
export function isWorkspacePermission(value: string): value is WorkspacePermission {
  return (WORKSPACE_ROLES as readonly string[]).includes(value);
}

/** The Lane role a stored role names; null for none, or one Lane doesn't know, which grants nothing. */
export const laneRole = (stored: string | null | undefined): WorkspacePermission | null =>
  stored && isWorkspacePermission(stored) ? stored : null;

/** The role behind the two flags a screen is given: `readOnly` for a Viewer, `isAdmin` for an Admin, else a Member. */
export const roleOfFlags = (viewer: { readOnly?: boolean; isAdmin?: boolean }): WorkspacePermission =>
  viewer.readOnly ? "viewer" : viewer.isAdmin ? "admin" : "member";

/** Admin or Member. */
export function canChangeThings(role: WorkspacePermission): boolean {
  return role === "admin" || role === "member";
}

/** #215: the paid seats are the Admins and Members, who can change things; Viewers are free. */
export const isPaidSeat = (role: WorkspacePermission | null): boolean => role !== null && canChangeThings(role);
export const PAID_ROLES = WORKSPACE_ROLES.filter(isPaidSeat);
export const FREE_ROLES = WORKSPACE_ROLES.filter((role) => !isPaidSeat(role));

/** Admin only: invites people, changes roles and runs the workspace's settings (Billing, Slack). */
export function managesWorkspace(role: WorkspacePermission): boolean {
  return role === "admin";
}

/**
 * Admin only: creates the workspace's own metrics ("Describe your own", in Settings → Metrics and the metric popup).
 * Members and Admins still add Standard metrics, and Members still edit names and how a metric is counted (2026-12-12).
 */
export function createsOwnMetrics(role: WorkspacePermission): boolean {
  return role === "admin";
}

/**
 * #661 (spec #660): every Lane role comments on a Request, Viewers included, and @mentions anyone in the workspace.
 * Commenting changes no Request, so it is its own rule rather than canChangeThings, which also opens filing, uploads
 * and edits. It takes the role as stored: one Lane doesn't know, or none, comments on nothing.
 */
export function canComment(role: string | null | undefined): boolean {
  return laneRole(role) !== null;
}

/**
 * #285: who can create Requests, the one rule behind every New Request (the list's Open group, /intake, Impact, the
 * sidebar, C and the palette): Admins and Members, the people who can change things. A Viewer files nothing, and
 * neither does a role Lane doesn't know.
 */
export function canCreateRequests(role: WorkspacePermission): boolean {
  return canChangeThings(role);
}

/**
 * #269 (A113): the account menu's Members item. Admins and Members see the Members page (a Viewer
 * doesn't); only an Admin invites people and changes their roles, so a Member's item says just "Members".
 */
export function membersItemLabel(role: WorkspacePermission): string | undefined {
  if (!canChangeThings(role)) return undefined;
  return role === "admin" ? "Invite and manage members" : "Members";
}

/** The role's name as people read it. */
export const ROLE_NAMES: Record<WorkspacePermission, string> = {
  admin: "Admin",
  member: "Member",
  viewer: "Viewer",
};
