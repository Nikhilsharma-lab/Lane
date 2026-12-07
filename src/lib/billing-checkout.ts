import "server-only";

import { and, count, eq, gt, isNotNull, isNull, ne, or, sql } from "drizzle-orm";

import { db, workspaceBilling, workspaces } from "@/db";
import { FOUNDING_DISCOUNT, foundingDiscountFor, type BillingPeriod } from "./billing-plan-rules";
import {
  PLAN_FLOWS,
  type BillingAccount,
  type CheckoutRequest,
  type PaymentEvent,
  type PaymentProvider,
  type PortalFlow,
} from "./payment-provider";
import type { Exec, Workspace } from "./billing";
import type { RequestTx } from "./request-change-store";

/** The one lock every founding place is given under; migration 0047's trigger takes it too. */
const lockFoundingPlaces = (tx: RequestTx) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtext('lane_founding_places'))`);

/** Founding places held by other workspaces: paid with the discount, or in a checkout that is still open. */
export async function foundingPlacesTaken(exec: Exec, orgId: string): Promise<number> {
  const [row] = await exec
    .select({ taken: count() })
    .from(workspaceBilling)
    .where(
      and(
        ne(workspaceBilling.orgId, orgId),
        or(isNotNull(workspaceBilling.foundingStartsAt), gt(workspaceBilling.foundingReservedUntil, sql`now()`)),
      ),
    );
  return row?.taken ?? 0;
}

/** How long a checkout page takes payment, and how long its founding place is kept after (the provider's event can come late). */
const CHECKOUT_OPEN_MS = 60 * 60 * 1000;
const FOUNDING_PLACE_GRACE_MS = 3 * 24 * 60 * 60 * 1000;

export const ALREADY_PAYING = "This workspace already pays for Lane.";
export const CHECKOUT_FAILED = "Couldn’t open the checkout page. Try again.";
export const WAITING_FOR_PAYMENT = "This workspace’s plan is waiting for payment. Update the card to pay what’s due.";

/**
 * Starts paying: a checkout on the payment provider's hosted page for the workspace's paid seats, in the period the
 * Admin chose. A founding place is kept for it if one is free (or the workspace already holds one), and the
 * checkout gets the discount; otherwise the list price. Nothing is paid until the provider reports it
 * (`recordPaymentEvent`). The caller guards the role and counts the seats.
 */
export async function startCheckout(
  ws: Workspace,
  input: { period: BillingPeriod; seats: number; email: string | null; origin: string },
  provider: PaymentProvider,
  now = new Date(),
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const expiresAt = new Date(now.getTime() + CHECKOUT_OPEN_MS);
  const decided = await db.transaction(async (tx) => {
    await tx.insert(workspaceBilling).values({ orgId: ws.orgId }).onConflictDoNothing();
    const [row] = await tx
      .select({
        planState: workspaceBilling.planState,
        customerId: workspaceBilling.providerCustomerId,
        subscriptionId: workspaceBilling.providerSubscriptionId,
        foundingStartsAt: workspaceBilling.foundingStartsAt,
      })
      .from(workspaceBilling)
      .where(eq(workspaceBilling.orgId, ws.orgId))
      .for("update");
    if (row.planState === "paying") return ALREADY_PAYING;
    // #216: a lapsed plan that hasn't ended is paid on the provider's card page; a second plan would bill twice.
    if (row.subscriptionId) return WAITING_FOR_PAYMENT;
    let discount: CheckoutRequest["foundingDiscount"] = null;
    if (row.foundingStartsAt) discount = foundingDiscountFor(row.foundingStartsAt, now);
    else {
      await lockFoundingPlaces(tx);
      if ((await foundingPlacesTaken(tx, ws.orgId)) < FOUNDING_DISCOUNT.workspaces) {
        await tx
          .update(workspaceBilling)
          .set({ foundingReservedUntil: new Date(expiresAt.getTime() + FOUNDING_PLACE_GRACE_MS) })
          .where(eq(workspaceBilling.orgId, ws.orgId));
        discount = foundingDiscountFor(null, now);
      }
    }
    return { discount, customerId: row.customerId, reserved: !row.foundingStartsAt && discount !== null };
  });
  if (typeof decided === "string") return { ok: false, error: decided };

  const billing = `${input.origin}/settings/profile?section=billing`;
  const started = await provider.startCheckout({
    orgId: ws.orgId,
    period: input.period,
    seats: input.seats,
    foundingDiscount: decided.discount,
    customer: decided.customerId ? { id: decided.customerId } : { email: input.email },
    successUrl: `${billing}&checkout=done`,
    cancelUrl: `${billing}&checkout=cancelled`,
    expiresAt,
  });
  if (started.ok) return { ok: true, url: started.url };
  console.error("[billing] checkout not started:", started.reason);
  if (decided.reserved)
    await db
      .update(workspaceBilling)
      .set({ foundingReservedUntil: null })
      .where(and(eq(workspaceBilling.orgId, ws.orgId), isNull(workspaceBilling.foundingStartsAt)));
  return { ok: false, error: CHECKOUT_FAILED };
}

export const NOTHING_PAID_YET = "This workspace hasn’t paid for Lane yet, so there’s no card or plan to change.";
export const NO_PLAN_TO_CHANGE = "This workspace has no plan to change. Pay for Lane to start one.";
export const BILLING_PAGE_FAILED = "Couldn’t open the billing page. Try again.";

async function providerIds(ws: Workspace) {
  const [row] = await db
    .select({
      customerId: workspaceBilling.providerCustomerId,
      subscriptionId: workspaceBilling.providerSubscriptionId,
    })
    .from(workspaceBilling)
    .where(eq(workspaceBilling.orgId, ws.orgId));
  return { customerId: row?.customerId ?? null, subscriptionId: row?.subscriptionId ?? null };
}

/**
 * #216: one of the payment provider's hosted billing pages for the workspace (change the billing period, update the
 * card, cancel), coming back to Settings → Billing. What changes there reaches Lane as the provider's events. The
 * card can be updated for any workspace the provider knows; the plan can be changed or cancelled only while there is
 * one. The caller guards the role.
 */
export async function openBillingPage(
  ws: Workspace,
  input: { flow: PortalFlow; origin: string },
  provider: PaymentProvider,
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const { customerId, subscriptionId } = await providerIds(ws);
  if (!customerId) return { ok: false, error: NOTHING_PAID_YET };
  if (!subscriptionId && PLAN_FLOWS.includes(input.flow)) return { ok: false, error: NO_PLAN_TO_CHANGE };
  const opened = await provider.openPortal({
    customerId,
    subscriptionId,
    flow: input.flow,
    returnUrl: `${input.origin}/settings/profile?section=billing`,
  });
  if (opened.ok) return { ok: true, url: opened.url };
  console.error("[billing] billing page not opened:", opened.reason);
  return { ok: false, error: BILLING_PAGE_FAILED };
}

/**
 * #216: what Settings → Billing shows from the payment provider: the next bill of the workspace's plan and its
 * latest invoices. A workspace the provider doesn't know has neither, and nothing is asked. Null when the provider
 * can't be read.
 */
export async function readBillingAccount(ws: Workspace, provider: PaymentProvider): Promise<BillingAccount | null> {
  const { customerId, subscriptionId } = await providerIds(ws);
  if (!customerId) return { nextBill: null, invoices: [] };
  const reading = await provider.readAccount({ customerId, subscriptionId });
  if (reading.ok) return reading.account;
  console.error("[billing] billing account not read:", reading.reason);
  return null;
}

/**
 * Records what the payment provider reported. A completed checkout makes the workspace paying, with its customer,
 * subscription and billing period; a checkout with the founding discount starts the workspace's two years (once).
 * The same event again changes nothing. An event for a workspace Lane doesn't know is ignored.
 */
export async function recordPaymentEvent(event: PaymentEvent): Promise<void> {
  if (event.kind === "subscription_changed") return recordSubscriptionChange(event);
  await db.transaction(async (tx) => {
    const [workspace] = await tx.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.id, event.orgId));
    if (!workspace) {
      console.error("[billing] payment event for an unknown workspace ignored");
      return;
    }
    await tx.insert(workspaceBilling).values({ orgId: event.orgId }).onConflictDoNothing();
    const [row] = await tx
      .select({
        planState: workspaceBilling.planState,
        subscriptionId: workspaceBilling.providerSubscriptionId,
        foundingStartsAt: workspaceBilling.foundingStartsAt,
      })
      .from(workspaceBilling)
      .where(eq(workspaceBilling.orgId, event.orgId))
      .for("update");
    if (row.planState === "paying" && row.subscriptionId === event.subscriptionId) return;
    await tx
      .update(workspaceBilling)
      .set({
        planState: "paying",
        billingPeriod: event.period,
        providerCustomerId: event.customerId,
        providerSubscriptionId: event.subscriptionId,
        ...(event.seats !== undefined && { billedSeats: event.seats }),
        payingSince: sql`coalesce(${workspaceBilling.payingSince}, now())`,
        // A new subscription: changes recorded for an earlier one say nothing about it (#216).
        ...(row.subscriptionId === event.subscriptionId ? {} : { subscriptionChangedAt: null, planEndsAt: null }),
      })
      .where(eq(workspaceBilling.orgId, event.orgId));
    if (event.foundingDiscount && !row.foundingStartsAt) {
      try {
        // Its own savepoint: the payment is recorded even if the place was somehow lost (refused past the 50th).
        await tx.transaction(async (place) => {
          await lockFoundingPlaces(place);
          await place
            .update(workspaceBilling)
            .set({ foundingStartsAt: sql`now()` })
            .where(eq(workspaceBilling.orgId, event.orgId));
        });
      } catch (error) {
        console.error(
          "[billing] founding discount paid for without a place:",
          error instanceof Error ? error.message : "unknown error",
        );
      }
    }
    // The checkout is over: a founding place is now kept by the start above, or not at all.
    await tx
      .update(workspaceBilling)
      .set({ foundingReservedUntil: null })
      .where(eq(workspaceBilling.orgId, event.orgId));
  });
}

/**
 * #216: a change to the plan the workspace pays with. Paying keeps (or makes) it paying, with its billing period and
 * the day a cancelled plan ends; unpaid or paused lapses it, and it can be paid again on the provider's page; ended
 * lapses it and the subscription is no longer the workspace's, so paying again is a new checkout. A change older
 * than the last one recorded, or for a subscription the workspace doesn't pay with, changes nothing. Lapsing
 * deletes nothing: only creating new Requests waits (`newRequestBlock`).
 */
async function recordSubscriptionChange(event: Extract<PaymentEvent, { kind: "subscription_changed" }>): Promise<void> {
  await db.transaction(async (tx) => {
    const [row] = await tx
      .select({ orgId: workspaceBilling.orgId, changedAt: workspaceBilling.subscriptionChangedAt })
      .from(workspaceBilling)
      .where(eq(workspaceBilling.providerSubscriptionId, event.subscriptionId))
      .for("update");
    if (!row) return;
    if (row.changedAt && row.changedAt > event.at) return;
    const ended = event.state === "ended";
    await tx
      .update(workspaceBilling)
      .set({
        planState: event.state === "paying" ? "paying" : "lapsed",
        ...(event.period ? { billingPeriod: event.period } : {}),
        planEndsAt: event.state === "paying" ? event.endsAt : null,
        subscriptionChangedAt: event.at,
        ...(ended ? { providerSubscriptionId: null } : {}),
      })
      .where(eq(workspaceBilling.orgId, row.orgId));
  });
}
