import "server-only";

import { asc, eq } from "drizzle-orm";

import { db, workspaceLabels } from "@/db";
import type { MemberAuth } from "@/lib/auth-guard";
import { DEFAULT_LABELS, type RequestLabel } from "@/lib/request-labels";
import { canChangeThings } from "@/lib/role-rules";

export type LabelCatalogue = { labels: RequestLabel[]; canCreate: boolean };

/**
 * The labels a member may use, every role alike: the defaults, the workspace's
 * own and its Projects' labels. Read by the (app) layout so
 * pickers start with them, and by the listLabels action for a client refresh.
 */
export async function loadLabels(auth: MemberAuth): Promise<LabelCatalogue> {
  const labels = await db
    .select({
      id: workspaceLabels.id,
      name: workspaceLabels.name,
      colour: workspaceLabels.colour,
      projectId: workspaceLabels.projectId,
    })
    .from(workspaceLabels)
    .where(eq(workspaceLabels.orgId, auth.orgId))
    .orderBy(asc(workspaceLabels.name));
  return { labels: [...DEFAULT_LABELS, ...labels], canCreate: canChangeThings(auth.role) };
}
