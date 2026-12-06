import "server-only";

import { and, eq, isNotNull, isNull, lt, or } from "drizzle-orm";

import { db, workspaceBilling } from "@/db";
import { paidSeats } from "./billing-plan-rules";
import { billingEnforced } from "./feature-switches";
import { paymentProvider, type PaymentProvider } from "./payment-provider";
import { afterResponse } from "./after-response";
import type { SeatsFollowed, Workspace, WorkspaceSeats } from "./billing";
import { workspaceRoster } from "./workspace-roster";

/** The workspace's seats, counted live from its member rows. Throws if they can't be read. */
export async function readSeats(ws: Workspace): Promise<WorkspaceSeats> {
  const [people, [row]] = await Promise.all([
    workspaceRoster(ws.orgId),
    db
      .select({ billed: workspaceBilling.billedSeats })
      .from(workspaceBilling)
      .where(eq(workspaceBilling.orgId, ws.orgId)),
  ]);
  return { adminsAndMembers: people.length, paid: paidSeats(people.length), billed: row?.billed ?? null };
}

/** How often a page view may compare a paying workspace's seats with its member rows. */
const SEAT_CHECK_EVERY_MS = 10 * 60 * 1000;

/**
 * Makes a paying workspace's billed seats follow its memberships: counts its Admins and Members (at least 3)
 * and tells the payment provider when that differs from what it bills. An added seat is charged part-month from
 * `now`; a removed one (or a Member made a Viewer) lowers the next bill. The provider is given the new total, so a
 * repeat changes nothing. Does nothing while billing isn't enforced or the workspace doesn't pay. `onlyIfDue` (a page
 * view) compares at most every 10 minutes; a change Lane itself makes (a role change) compares straight away.
 * Never throws: when the members can't be read or the provider can't be reached it reports `failed`, and a later
 * check tries again.
 */
export async function followSeatChanges(
  ws: Workspace,
  {
    provider = paymentProvider(),
    now = new Date(),
    onlyIfDue = false,
  }: { provider?: PaymentProvider | null; now?: Date; onlyIfDue?: boolean } = {},
): Promise<SeatsFollowed> {
  if (!billingEnforced()) return { kind: "off" };
  try {
    const paying = and(
      eq(workspaceBilling.orgId, ws.orgId),
      eq(workspaceBilling.planState, "paying"),
      isNotNull(workspaceBilling.providerSubscriptionId),
    );
    const due = or(
      isNull(workspaceBilling.seatsCheckedAt),
      lt(workspaceBilling.seatsCheckedAt, new Date(now.getTime() - SEAT_CHECK_EVERY_MS)),
    );
    const columns = { subscriptionId: workspaceBilling.providerSubscriptionId, billed: workspaceBilling.billedSeats };
    // A due check claims its turn in the same statement, so many page views at once count once.
    const [row] = onlyIfDue
      ? await db.update(workspaceBilling).set({ seatsCheckedAt: now }).where(and(paying, due)).returning(columns)
      : await db.select(columns).from(workspaceBilling).where(paying);
    if (!row?.subscriptionId) {
      if (!onlyIfDue) return { kind: "not_paying" };
      const [stillPaying] = await db.select({ orgId: workspaceBilling.orgId }).from(workspaceBilling).where(paying);
      return { kind: stillPaying ? "not_due" : "not_paying" };
    }

    const seats = paidSeats((await workspaceRoster(ws.orgId)).length);
    const record = () =>
      db
        .update(workspaceBilling)
        .set({ billedSeats: seats, seatsCheckedAt: now })
        .where(eq(workspaceBilling.orgId, ws.orgId));
    if (row.billed === seats) {
      await record();
      return { kind: "unchanged", seats };
    }
    // Seats Lane didn't know it bills (a payment reported without them) are set for the next bill, with nothing charged now.
    const added = row.billed !== null && seats > row.billed;
    const changed = provider
      ? await provider.changeSeats({
          subscriptionId: row.subscriptionId,
          seats,
          charge: added ? "part_month_now" : "next_bill",
          at: now,
        })
      : null;
    if (!changed?.ok) {
      console.error("[billing] seats not changed:", changed?.reason ?? "no payment provider");
      return { kind: "failed" };
    }
    await record();
    if (row.billed === null) return { kind: "set", seats };
    return { kind: added ? "added" : "removed", from: row.billed, to: seats };
  } catch (error) {
    console.error("[billing] seats not followed:", error instanceof Error ? error.message : "unknown error");
    return { kind: "failed" };
  }
}

/**
 * From any page view: follows the workspace's seats after the response, if a check is due. This is how a seat
 * changed with no check of its own (an invitation accepted, someone who left) reaches the bill. Reads nothing while billing isn't
 * enforced.
 */
export function followSeatChangesAfterResponse(ws: Workspace): void {
  if (!billingEnforced()) return;
  afterResponse("billing", () => followSeatChanges(ws, { onlyIfDue: true }));
}
