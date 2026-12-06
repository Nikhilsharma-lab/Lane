import { createHmac, timingSafeEqual } from "node:crypto";
import type { BillingPeriod } from "./billing-plan-rules";
import type { Invoice, PaymentEvent, SubscriptionState } from "./payment-provider";

/** How old a signed Stripe event may be, as Stripe's own libraries allow. */
const STRIPE_TOLERANCE_SECONDS = 300;

const INVOICE_STATUSES = new Set<Invoice["status"]>(["open", "paid", "void", "uncollectible"]);

/** A Stripe invoice as Lane lists it; drafts aren't issued yet, so aren't listed. */
export function invoiceOf(raw: Record<string, unknown>): Invoice[] {
  const status = raw.status as Invoice["status"];
  if (
    !INVOICE_STATUSES.has(status) ||
    typeof raw.id !== "string" ||
    typeof raw.created !== "number" ||
    typeof raw.total !== "number"
  )
    return [];
  return [
    {
      id: raw.id,
      number: typeof raw.number === "string" ? raw.number : null,
      issuedAt: new Date(raw.created * 1000),
      amountCents: raw.total,
      currency: String(raw.currency ?? "usd"),
      status,
      url: typeof raw.hosted_invoice_url === "string" ? raw.hosted_invoice_url : null,
    },
  ];
}

export type StripeEnvelope = { type?: string; created?: number; data?: { object?: Record<string, unknown> } };

/** Stripe subscription statuses, by what they mean for the plan; any other (`incomplete`) is still a checkout. */
const SUBSCRIPTION_STATES: Record<string, SubscriptionState> = {
  active: "paying",
  trialing: "paying",
  past_due: "paying",
  unpaid: "lapsed",
  paused: "lapsed",
  canceled: "ended",
  incomplete_expired: "ended",
};
const INTERVALS: Record<string, BillingPeriod> = { year: "yearly", month: "monthly" };
const SUBSCRIPTION_EVENTS = new Set([
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
]);

/** A Stripe subscription event as the plan's state, or null for one that says nothing about the plan. */
export function subscriptionEvent(envelope: StripeEnvelope): PaymentEvent | null {
  const subscription = envelope.data?.object;
  if (
    !SUBSCRIPTION_EVENTS.has(envelope.type ?? "") ||
    !subscription ||
    typeof subscription.id !== "string" ||
    typeof envelope.created !== "number"
  )
    return null;
  const state =
    envelope.type === "customer.subscription.deleted" ? "ended" : SUBSCRIPTION_STATES[String(subscription.status)];
  if (!state) return null;
  const item = ((subscription.items as { data?: Record<string, unknown>[] } | undefined)?.data ?? [])[0] ?? {};
  const interval = (item.price as { recurring?: { interval?: string } } | undefined)?.recurring?.interval;
  // Stripe moved the period's end onto the subscription's items (API 2025-03-31); older versions keep it on the subscription.
  const periodEnd = Number(item.current_period_end ?? subscription.current_period_end);
  const cancelAt = Number(subscription.cancel_at);
  const endsAt =
    cancelAt > 0 ? cancelAt : subscription.cancel_at_period_end === true && periodEnd > 0 ? periodEnd : null;
  return {
    kind: "subscription_changed",
    subscriptionId: subscription.id,
    state,
    period: (interval && INTERVALS[interval]) || null,
    endsAt: state === "paying" && endsAt ? new Date(endsAt * 1000) : null,
    at: new Date(envelope.created * 1000),
  };
}

/** Stripe's `Stripe-Signature`: `t=<seconds>,v1=<hex HMAC-SHA256 of "t.body">`, any v1 matching, within the tolerance. */
export function stripeSignatureValid(body: string, header: string | null, secret: string, now: Date): boolean {
  if (!header) return false;
  const parts = header.split(",").map((part) => part.split("=") as [string, string | undefined]);
  const timestamp = Number(parts.find(([key]) => key === "t")?.[1]);
  if (!Number.isFinite(timestamp) || Math.abs(now.getTime() / 1000 - timestamp) > STRIPE_TOLERANCE_SECONDS)
    return false;
  const expected = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest();
  return parts.some(([key, value]) => {
    if (key !== "v1" || !value || !/^[0-9a-f]{64}$/i.test(value)) return false;
    return timingSafeEqual(Buffer.from(value, "hex"), expected);
  });
}
