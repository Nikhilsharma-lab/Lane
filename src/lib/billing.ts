import "server-only";

import { eq } from "drizzle-orm";

import { db, freeRequestAllowances, workspaceBilling, workspaces } from "@/db";
import { FOUNDING_DISCOUNT, foundingDiscountFor, foundingEndsAt, type BillingPeriod } from "./billing-plan-rules";
import { billingEnforced } from "./feature-switches";
import { creationBlock, type FreeRequests, type PlanState } from "./free-request-rules";
import { foundingPlacesTaken } from "./billing-checkout";
import { decideFreeRequests, stateOf } from "./billing-free-requests";
import type { WorkspaceScope } from "./auth-guard";
import type { RequestTx } from "./request-change-store";

/**
 * #213 (spec #195, item 5): the billing module. It owns the Free Requests count and the plan state; nothing else
 * reads or writes `workspace_billing` or `free_request_allowances`. The count itself is kept by the database
 * (migration 0046): every Request created counts, deleted ones too, and a Guest submission once it is taken on.
 * Access is the caller's job: pages and actions guard the role, then pass only `{ orgId }`.
 *
 * #214 adds paying: checkout on the payment provider's hosted page (`src/lib/payment-provider.ts`), the plan state
 * the provider's events set, and the founding discount for the first 50 paying workspaces, for two years.
 *
 * #215 adds seat counting: paid seats are the workspace's Admins plus Members, at least 3. This module stores no
 * membership, only the number the provider bills; a paying workspace's seats follow its member rows
 * (`followSeatChanges`).
 */

export type Workspace = WorkspaceScope;
export type Exec = typeof db | RequestTx;

export type WorkspaceFreeRequests = { planState: PlanState; free: FreeRequests };

export type WorkspacePlan = {
  planState: PlanState;
  /** How the workspace pays, once it has paid. */
  period: BillingPeriod | null;
  /** `offered`: a checkout now gets the founding discount. `endsAt`: when this workspace's founding discount ends. */
  founding: { offered: boolean; endsAt: Date | null };
  /** #216: the day a cancelled plan stops (it pays until then), or null while it renews. */
  endsAt: Date | null;
  /** #216: the provider knows the workspace (its card and invoices can be opened). */
  customer: boolean;
  /** #216: the workspace has a plan with the provider (its period can be changed, or it can be cancelled). */
  subscription: boolean;
};

/** What Settings → Billing shows about the plan: its state, how it is billed, and the founding discount. */
export async function readPlan(ws: Workspace, now = new Date()): Promise<WorkspacePlan> {
  const [row] = await db
    .select({
      planState: workspaceBilling.planState,
      period: workspaceBilling.billingPeriod,
      foundingStartsAt: workspaceBilling.foundingStartsAt,
      endsAt: workspaceBilling.planEndsAt,
      customerId: workspaceBilling.providerCustomerId,
      subscriptionId: workspaceBilling.providerSubscriptionId,
    })
    .from(workspaceBilling)
    .where(eq(workspaceBilling.orgId, ws.orgId));
  const startsAt = row?.foundingStartsAt ?? null;
  const offered = startsAt
    ? foundingDiscountFor(startsAt, now) !== null
    : (await foundingPlacesTaken(db, ws.orgId)) < FOUNDING_DISCOUNT.workspaces;
  return {
    planState: row?.planState ?? "free",
    period: row?.period ?? null,
    founding: { offered, endsAt: startsAt && foundingEndsAt(startsAt) },
    endsAt: row?.endsAt ?? null,
    customer: Boolean(row?.customerId),
    subscription: Boolean(row?.subscriptionId),
  };
}

/**
 * Why a new Request (or taking on a Guest submission) is refused right now, or null to go ahead. Nothing is
 * refused while billing isn't enforced, and then this reads nothing. Inside a transaction it first locks the
 * workspace's row, the same lock that numbers new Requests, then the allowance it shares, so two people (in one
 * workspace or two sharing the allowance) can't both file the last Free Request. Outside one (the early check before
 * the AI review) it also decides an undecided allowance.
 */
export async function newRequestBlock(ws: Workspace, tx?: RequestTx): Promise<string | null> {
  if (!billingEnforced()) return null;
  if (tx) {
    await tx.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.id, ws.orgId)).for("update");
    await tx
      .select({ key: freeRequestAllowances.allowanceKey })
      .from(freeRequestAllowances)
      .innerJoin(workspaceBilling, eq(workspaceBilling.allowanceKey, freeRequestAllowances.allowanceKey))
      .where(eq(workspaceBilling.orgId, ws.orgId))
      .for("update", { of: freeRequestAllowances });
  } else await decideFreeRequests(ws);
  return creationBlock(await stateOf(tx ?? db, ws.orgId), { enforced: true });
}

export type WorkspaceSeats = {
  /** Admins and Members right now. Guests and Viewers are free. */
  adminsAndMembers: number;
  /** The paid seats: Admins and Members, at least 3. */
  paid: number;
  /** The paid seats the payment provider bills now, or null while the workspace doesn't pay. */
  billed: number | null;
};

/** What following the workspace's memberships did. `set`: the provider was told the seats Lane hadn't known. */
export type SeatsFollowed =
  | { kind: "off" | "not_paying" | "not_due" | "failed" }
  | { kind: "unchanged" | "set"; seats: number }
  | { kind: "added" | "removed"; from: number; to: number };
