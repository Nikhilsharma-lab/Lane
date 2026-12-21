"use client";

import type { WorkspacePermission } from "@/lib/auth-guard";
import { ROLE_DESCRIPTIONS, type WorkspaceMember } from "@/lib/member-role-rules";
import { ROLE_NAMES, WORKSPACE_ROLES } from "@/lib/role-rules";

export const roleName = (role: WorkspacePermission | null) => (role ? ROLE_NAMES[role] : "Another role");
/** The roles an Admin can give (#393: all of them, in every workspace), as the role picker and the invite's Role choice list them. */
export const ROLE_OPTIONS = WORKSPACE_ROLES.map((role) => ({
  value: role,
  label: ROLE_NAMES[role],
  description: ROLE_DESCRIPTIONS[role],
}));
export const withArticle = (role: WorkspacePermission) => `${role === "admin" ? "an" : "a"} ${ROLE_NAMES[role]}`;
/** The accepted prototype's rule (#346): a person's first name is their name up to its first space. */
export const firstName = (name: string) => name.trim().split(" ")[0];
/** The accepted prototype's matching (#325): a person's shown name or address contains what was typed. */
export const matches = (person: WorkspaceMember, needle: string) =>
  !needle || `${person.name} ${person.email}`.toLowerCase().includes(needle);
