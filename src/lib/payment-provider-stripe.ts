import { FOUNDING_DISCOUNT, PAID_SEAT_MINIMUM, PLAN_FLOWS } from "./billing-plan-rules";
import type { StripeBilling } from "./feature-switches";
import type { PaymentProvider } from "./payment-provider";
import {
  invoiceOf,
  stripeSignatureValid,
  subscriptionEvent,
  type StripeEnvelope,
} from "./payment-provider-stripe-events";

/** How many invoices Settings → Billing lists; older ones stay on the provider's pages. */
export const INVOICES_SHOWN = 12;

export const STRIPE_API = "https://api.stripe.com/v1";

type Fetch = typeof fetch;

/**
 * The Stripe adapter: Stripe Checkout (a hosted page) in subscription mode, with the yearly or monthly Price per
 * seat, and the founding coupon. Events are checked against the webhook signing secret. Seat changes (#215) set the
 * subscription's quantity: an added seat prorated and invoiced at once, a removed one with no proration, so only the
 * next bill is lower. Failures come back as reasons (never thrown) carrying no key, address or card detail.
 */
export function stripePaymentProvider(
  config: Extract<StripeBilling, { on: true }>,
  { fetch: send = fetch }: { fetch?: Fetch } = {},
): PaymentProvider {
  type Answer = { ok: true; answer: Record<string, unknown> } | { ok: false; status: number; code?: string };
  const post = (path: string, form: URLSearchParams) => call(path, form);
  async function call(path: string, form?: URLSearchParams): Promise<Answer> {
    try {
      const response = await send(`${STRIPE_API}${path}`, {
        method: form ? "POST" : "GET",
        headers: {
          Authorization: `Bearer ${config.secretKey}`,
          ...(form && { "Content-Type": "application/x-www-form-urlencoded" }),
        },
        body: form?.toString(),
        signal: AbortSignal.timeout(10_000),
      });
      const answer = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      if (response.ok) return { ok: true, answer };
      const code = (answer.error as { code?: string } | undefined)?.code;
      return { ok: false, status: response.status, code };
    } catch {
      return { ok: false, status: 0 };
    }
  }

  /** The founding coupon for a full two years; a shorter one (a founding workspace paying again) made once by name. */
  async function couponFor(discount: { percentOff: number; months: number }): Promise<string | null> {
    if (discount.months === FOUNDING_DISCOUNT.months && discount.percentOff === FOUNDING_DISCOUNT.percentOff)
      return config.foundingCoupon;
    const id = `lane_founding_${discount.percentOff}_${discount.months}m`;
    const made = await post(
      "/coupons",
      new URLSearchParams({
        id,
        percent_off: String(discount.percentOff),
        duration: "repeating",
        duration_in_months: String(discount.months),
        name: "Lane founding discount",
      }),
    );
    return made.ok || made.code === "resource_already_exists" ? id : null;
  }

  return {
    async startCheckout(request) {
      const form = new URLSearchParams({
        mode: "subscription",
        "line_items[0][price]": request.period === "yearly" ? config.priceYearly : config.priceMonthly,
        "line_items[0][quantity]": String(request.seats),
        success_url: request.successUrl,
        cancel_url: request.cancelUrl,
        client_reference_id: request.orgId,
        expires_at: String(Math.floor(request.expiresAt.getTime() / 1000)),
        "metadata[org_id]": request.orgId,
        "metadata[period]": request.period,
        "metadata[founding]": request.foundingDiscount ? "1" : "0",
        "metadata[seats]": String(request.seats),
        "subscription_data[metadata][org_id]": request.orgId,
      });
      if ("id" in request.customer) form.set("customer", request.customer.id);
      else if (request.customer.email) form.set("customer_email", request.customer.email);
      if (request.foundingDiscount) {
        const coupon = await couponFor(request.foundingDiscount);
        if (!coupon) return { ok: false, reason: "stripe_coupon" };
        form.set("discounts[0][coupon]", coupon);
      }
      const made = await post("/checkout/sessions", form);
      if (!made.ok) return { ok: false, reason: made.status ? `stripe_${made.status}` : "stripe_unreachable" };
      const { id, url } = made.answer as { id?: string; url?: string };
      return id && url ? { ok: true, checkoutId: id, url } : { ok: false, reason: "stripe_no_url" };
    },

    async readEvent(body, headers, now) {
      if (!stripeSignatureValid(body, headers.get("stripe-signature"), config.webhookSecret, now)) return { ok: false };
      let parsed: StripeEnvelope;
      try {
        parsed = JSON.parse(body);
      } catch {
        return { ok: false };
      }
      if (parsed.type?.startsWith("customer.subscription.")) return { ok: true, event: subscriptionEvent(parsed) };
      const session = parsed.data?.object;
      if (parsed.type !== "checkout.session.completed" || !session || session.mode !== "subscription")
        return { ok: true, event: null };
      const metadata = (session.metadata ?? {}) as Record<string, string | undefined>;
      const idOf = (value: unknown) => (typeof value === "string" ? value : (value as { id?: string } | null)?.id);
      const [customerId, subscriptionId] = [idOf(session.customer), idOf(session.subscription)];
      const orgId = metadata.org_id ?? (session.client_reference_id as string | undefined);
      const period = metadata.period;
      if (!orgId || !customerId || !subscriptionId || (period !== "yearly" && period !== "monthly"))
        return { ok: true, event: null };
      const seats = Number(metadata.seats);
      return {
        ok: true,
        event: {
          kind: "checkout_completed",
          orgId,
          checkoutId: String(session.id),
          customerId,
          subscriptionId,
          period,
          foundingDiscount: metadata.founding === "1",
          ...(Number.isInteger(seats) && seats >= PAID_SEAT_MINIMUM && { seats }),
        },
      };
    },

    async changeSeats({ subscriptionId, seats, charge, at }) {
      const failed = (answer: { status: number }) => ({
        ok: false as const,
        reason: answer.status ? `stripe_${answer.status}` : "stripe_unreachable",
      });
      const path = `/subscriptions/${encodeURIComponent(subscriptionId)}`;
      const found = await call(path);
      if (!found.ok) return failed(found);
      // Lane's subscriptions have one item: the seat price, with the seats as its quantity.
      const item = (found.answer.items as { data?: { id?: string }[] } | undefined)?.data?.[0]?.id;
      if (!item) return { ok: false, reason: "stripe_no_item" };
      const form = new URLSearchParams({ "items[0][id]": item, "items[0][quantity]": String(seats) });
      if (charge === "part_month_now") {
        form.set("proration_behavior", "always_invoice");
        form.set("proration_date", String(Math.floor(at.getTime() / 1000)));
      } else form.set("proration_behavior", "none");
      const changed = await post(path, form);
      return changed.ok ? { ok: true } : failed(changed);
    },

    // The Customer Portal, deep-linked to one flow; what each flow offers (both prices, cancelling at the period's
    // end, the invoice history) is the portal's configuration in Stripe (docs/deferred/notifications.md,
    // "Switching billing enforcement on").
    async openPortal(request) {
      if (!request.subscriptionId && PLAN_FLOWS.includes(request.flow)) return { ok: false, reason: "no_subscription" };
      const form = new URLSearchParams({ customer: request.customerId, return_url: request.returnUrl });
      // Keeping a cancelled plan has no deep link: the portal's own page offers "Renew" for it.
      if (request.flow !== "renew") {
        if (request.flow === "update_card") form.set("flow_data[type]", "payment_method_update");
        else {
          const type = request.flow === "cancel" ? "subscription_cancel" : "subscription_update";
          form.set("flow_data[type]", type);
          form.set(`flow_data[${type}][subscription]`, request.subscriptionId!);
        }
        form.set("flow_data[after_completion][type]", "redirect");
        form.set("flow_data[after_completion][redirect][return_url]", request.returnUrl);
      }
      const made = await post("/billing_portal/sessions", form);
      if (!made.ok) return { ok: false, reason: made.status ? `stripe_${made.status}` : "stripe_unreachable" };
      const { url } = made.answer as { url?: string };
      return url ? { ok: true, url } : { ok: false, reason: "stripe_no_url" };
    },

    async readAccount({ customerId, subscriptionId }) {
      const listed = await call(
        `/invoices?${new URLSearchParams({ customer: customerId, limit: String(INVOICES_SHOWN) })}`,
      );
      if (!listed.ok) return { ok: false, reason: listed.status ? `stripe_${listed.status}` : "stripe_unreachable" };
      const invoices = ((listed.answer.data ?? []) as Record<string, unknown>[]).flatMap(invoiceOf);
      if (!subscriptionId) return { ok: true, account: { nextBill: null, invoices } };
      // A plan that is cancelled (or has nothing left to bill) has no next invoice: Stripe answers 4xx.
      const preview = await post(
        "/invoices/create_preview",
        new URLSearchParams({ customer: customerId, subscription: subscriptionId }),
      );
      if (!preview.ok)
        return preview.status >= 400 && preview.status < 500
          ? { ok: true, account: { nextBill: null, invoices } }
          : { ok: false, reason: preview.status ? `stripe_${preview.status}` : "stripe_unreachable" };
      const {
        amount_due: amount,
        currency,
        next_payment_attempt: attempt,
        period_end: periodEnd,
      } = preview.answer as {
        amount_due?: number;
        currency?: string;
        next_payment_attempt?: number | null;
        period_end?: number;
      };
      const on = attempt ?? periodEnd;
      const nextBill =
        typeof amount === "number" && currency && on
          ? { amountCents: amount, currency, on: new Date(on * 1000) }
          : null;
      return { ok: true, account: { nextBill, invoices } };
    },
  };
}
