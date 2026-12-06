import "server-only";

import { and, eq, ne, sql } from "drizzle-orm";

import { db, freeRequestAllowances, profiles, workspaceBilling, workspaces } from "@/db";
import { allowanceKeyOf, freeRequestsOf, type FreeRequestsState } from "./free-request-rules";
import type { Exec, Workspace, WorkspaceFreeRequests } from "./billing";
import type { RequestTx } from "./request-change-store";

/**
 * The workspace's count, and the allowance it shares with what every other workspace sharing it has counted
 * (decision 2026-10-26: a company domain's 4 Free Requests, or one person's, are shared by all its workspaces).
 */
export async function stateOf(exec: Exec, orgId: string): Promise<FreeRequestsState> {
  const [row] = await exec
    .select({
      planState: workspaceBilling.planState,
      used: workspaceBilling.freeRequestsUsed,
      key: workspaceBilling.allowanceKey,
    })
    .from(workspaceBilling)
    .where(eq(workspaceBilling.orgId, orgId));
  if (!row) return { planState: "free", used: 0, allowance: null };
  if (row.key === null) return { planState: row.planState, used: row.used, allowance: null };
  const [elsewhere] = await exec
    .select({ used: sql<number>`coalesce(sum(${workspaceBilling.freeRequestsUsed}), 0)::int` })
    .from(workspaceBilling)
    .where(and(eq(workspaceBilling.allowanceKey, row.key), ne(workspaceBilling.orgId, orgId)));
  return { planState: row.planState, used: row.used, allowance: allowanceOfKey(row.key, elsewhere?.used ?? 0) };
}

/** The kind and domain a stored allowance key names (a personal one is a whole address). */
function allowanceOfKey(key: string, usedElsewhere: number): FreeRequestsState["allowance"] {
  const at = key.indexOf("@");
  return at < 0
    ? { kind: "company_domain", domain: key, usedElsewhere }
    : { kind: "personal_email", domain: key.slice(at + 1), usedElsewhere };
}

/** What Settings → Billing shows: the plan state and the Free Requests left. */
export async function readFreeRequests(ws: Workspace): Promise<WorkspaceFreeRequests> {
  const state = await stateOf(db, ws.orgId);
  return { planState: state.planState, free: freeRequestsOf(state) };
}

/** Whether this workspace's allowance has been decided (looked up for its creator). */
export async function freeRequestsDecided(ws: Workspace): Promise<boolean> {
  return (await stateOf(db, ws.orgId)).allowance !== null;
}

/**
 * Claims the Free Requests of the allowance `creatorEmail` names for this workspace: every workspace that claims a
 * company domain (or a personal address) shares its 4, so a later one gets whatever is left. The first to claim it
 * holds it (`holds_allowance`, kept as a record). Decided once; an address that names no allowance (or none at all)
 * leaves it undecided.
 */
export async function claimFreeRequests(ws: Workspace, creatorEmail: string | null, exec: Exec = db): Promise<void> {
  const allowance = creatorEmail ? allowanceKeyOf(creatorEmail) : null;
  if (!allowance) return;
  await exec.transaction(async (tx) => {
    await tx.insert(workspaceBilling).values({ orgId: ws.orgId }).onConflictDoNothing();
    const [row] = await tx
      .select({ held: workspaceBilling.holdsAllowance })
      .from(workspaceBilling)
      .where(eq(workspaceBilling.orgId, ws.orgId))
      .for("update");
    if (row?.held !== null) return;
    await tx
      .insert(freeRequestAllowances)
      .values({ allowanceKey: allowance.key, kind: allowance.kind, orgId: ws.orgId })
      .onConflictDoNothing();
    const [holder] = await tx
      .select({ orgId: freeRequestAllowances.orgId })
      .from(freeRequestAllowances)
      .where(eq(freeRequestAllowances.allowanceKey, allowance.key));
    await tx
      .update(workspaceBilling)
      .set({ allowanceKey: allowance.key, holdsAllowance: holder?.orgId === ws.orgId })
      .where(eq(workspaceBilling.orgId, ws.orgId));
  });
}

/** The email of the workspace's creator (`organizations.owner_id`), or null when either isn't known. */
async function creatorEmailOf(exec: Exec, ws: Workspace): Promise<string | null> {
  const [creator] = await exec
    .select({ email: profiles.email })
    .from(workspaces)
    .innerJoin(profiles, eq(profiles.id, workspaces.ownerUserId))
    .where(eq(workspaces.id, ws.orgId));
  return creator?.email ?? null;
}

/** Decides a new workspace's allowance in the transaction that saves its creator. Throws, so neither is saved alone. */
export async function decideFreeRequestsWithCreator(tx: RequestTx, ws: Workspace): Promise<void> {
  await claimFreeRequests(ws, await creatorEmailOf(tx, ws), tx);
}

/**
 * Decides the workspace's allowance from its creator's email, if it isn't decided yet. Never throws: a workspace whose
 * creator isn't known stays undecided, and so keeps its 4 Free Requests.
 */
export async function decideFreeRequests(ws: Workspace): Promise<void> {
  try {
    if (await freeRequestsDecided(ws)) return;
    await claimFreeRequests(ws, await creatorEmailOf(db, ws));
  } catch (error) {
    console.error(
      "[billing] Free Requests allowance not decided:",
      error instanceof Error ? error.message : "unknown error",
    );
  }
}
