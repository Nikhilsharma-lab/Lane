/**
 * #214 (spec #195, item 5): the payment-provider interface the billing module pays through, with its adapters.
 * Checkout happens on the provider's own hosted page; the provider then tells Lane, by a signed event to
 * `POST /api/billing/webhook`, that a workspace paid. The Stripe adapter is used only when every Stripe name is set
 * (`src/lib/feature-switches.ts`); otherwise there is no provider and paying isn't available. Tests use the
 * recording stand-in, which sends nothing anywhere.
 */
import type { BillingPeriod, PortalFlow } from "./billing-plan-rules";
import { stripeBilling } from "./feature-switches";
import { stripePaymentProvider } from "./payment-provider-stripe";

export type CheckoutRequest = {
  orgId: string;
  period: BillingPeriod;
  /** Paid seats, at least 3. */
  seats: number;
  /** The founding discount this checkout gets, or null for the list price. */
  foundingDiscount: { percentOff: number; months: number } | null;
  /** The workspace's customer at the provider once it has one; before that, the paying Admin's address. */
  customer: { id: string } | { email: string | null };
  successUrl: string;
  cancelUrl: string;
  /** The hosted page stops taking payment after this. */
  expiresAt: Date;
};

export type CheckoutStarted = { ok: true; checkoutId: string; url: string } | { ok: false; reason: string };

/**
 * #216: what a subscription is now. `paying`: paid up (or its payment still being retried). `lapsed`: unpaid or
 * paused, and can be paid again on the provider's page. `ended`: cancelled for good; paying again is a new checkout.
 */
export type SubscriptionState = "paying" | "lapsed" | "ended";

/**
 * What the provider reports. A completed checkout carries the founding flag Lane gave it. A subscription change
 * (#216) carries the plan's state, its billing period, when a cancelled plan stops (`endsAt`) and when the provider
 * made the change (`at`), so an older change arriving late can't undo a newer one.
 */
export type PaymentEvent =
  | {
      kind: "checkout_completed";
      orgId: string;
      checkoutId: string;
      customerId: string;
      subscriptionId: string;
      period: BillingPeriod;
      foundingDiscount: boolean;
      /** The paid seats the checkout was for (#215), when the provider says. */
      seats?: number;
    }
  | {
      kind: "subscription_changed";
      subscriptionId: string;
      state: SubscriptionState;
      period: BillingPeriod | null;
      endsAt: Date | null;
      at: Date;
    };

/** `event: null` is a genuine event Lane has no use for; `ok: false` is one that isn't from the provider. */
export type EventReading = { ok: true; event: PaymentEvent | null } | { ok: false };

/** #216: the provider's hosted billing pages an Admin can open from Settings → Billing. */
export { PLAN_FLOWS, PORTAL_FLOWS, type PortalFlow } from "./billing-plan-rules";

export type PortalRequest = { customerId: string; subscriptionId: string | null; flow: PortalFlow; returnUrl: string };
export type PortalOpened = { ok: true; url: string } | { ok: false; reason: string };

/** An invoice as the provider issued it; `url` is its own hosted page. */
export type Invoice = {
  id: string;
  number: string | null;
  issuedAt: Date;
  amountCents: number;
  currency: string;
  status: "open" | "paid" | "void" | "uncollectible";
  url: string | null;
};
export type BillingAccount = {
  nextBill: { amountCents: number; currency: string; on: Date } | null;
  invoices: Invoice[];
};
export type AccountReading = { ok: true; account: BillingAccount } | { ok: false; reason: string };

/**
 * #215: a paying workspace's paid seats changed. `seats` is the new number billed (at least 3). An added seat is
 * charged part-month from `at`, straight away (`part_month_now`); a removed one only lowers the next bill
 * (`next_bill`), with nothing charged or refunded now.
 */
export type SeatChange = { subscriptionId: string; seats: number; charge: "part_month_now" | "next_bill"; at: Date };
export type SeatsChanged = { ok: true } | { ok: false; reason: string };

export type PaymentProvider = {
  startCheckout(request: CheckoutRequest): Promise<CheckoutStarted>;
  readEvent(body: string, headers: Headers, now: Date): Promise<EventReading>;
  /** #216: a hosted page to change the billing period, update the card or cancel; the Admin comes back to `returnUrl`. */
  openPortal(request: PortalRequest): Promise<PortalOpened>;
  /** #216: the customer's latest invoices, newest first, and the next bill of its plan (none without one). */
  readAccount(request: { customerId: string; subscriptionId: string | null }): Promise<AccountReading>;
  /** #215: bill a new number of paid seats. */
  changeSeats(change: SeatChange): Promise<SeatsChanged>;
};

/** The payment provider, or null while paying isn't set up (no Stripe keys). */
export function paymentProvider(env: Record<string, string | undefined> = process.env): PaymentProvider | null {
  const stripe = stripeBilling(env);
  return stripe.on ? stripePaymentProvider(stripe) : null;
}
