import { and, eq } from "drizzle-orm";
import { db, projects } from "@/db";
import type { MemberAuth } from "@/lib/auth-guard";

/** Every Project in the workspace, for every role (#665). Shared by picker, duplicate resolution and Intake validation. */
export function accessibleProjectsWhere(auth: Pick<MemberAuth, "orgId">) {
  return eq(projects.orgId, auth.orgId);
}

export async function canUseProject(projectId: string | null, auth: Pick<MemberAuth, "orgId">) {
  if (projectId === null) return true;
  const [project] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(accessibleProjectsWhere(auth), eq(projects.id, projectId)))
    .limit(1);
  return Boolean(project);
}
