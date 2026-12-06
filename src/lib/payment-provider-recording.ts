import { PLAN_FLOWS } from "./billing-plan-rules";
import type {
  BillingAccount,
  CheckoutRequest,
  CheckoutStarted,
  EventReading,
  PaymentEvent,
  PaymentProvider,
  PortalRequest,
  SeatChange,
  SeatsChanged,
} from "./payment-provider";

const STAND_IN_SIGNATURE = "lane-stand-in-signature";

type SubscriptionChange = Extract<PaymentEvent, { kind: "subscription_changed" }>;

export type RecordingPaymentProvider = PaymentProvider & {
  checkouts: CheckoutRequest[];
  /** #215: every seat change asked for. */
  seatChanges: SeatChange[];
  /** #216: every hosted billing page opened. */
  portals: PortalRequest[];
  /** #216: what `readAccount` answers; "unavailable" makes it fail. */
  account: BillingAccount | "unavailable";
  headers(): Headers;
  complete(index?: number, ids?: { customerId?: string; subscriptionId?: string }): string;
  /** #216: the event body the provider would send when a subscription changes. */
  changeSubscription(
    subscriptionId: string,
    change: Partial<Omit<SubscriptionChange, "kind" | "subscriptionId">> & Pick<SubscriptionChange, "state">,
  ): string;
};

/**
 * The stand-in: records every checkout and hosted billing page and answers with made-up pages. `complete` gives the
 * signed event body the provider would send once that checkout is paid, `changeSubscription` the one for a plan that
 * changed (#216), and `headers` the signature they would carry. Seat changes are recorded in `seatChanges` (#215).
 */
export function recordingPaymentProvider({
  fail = false,
  failSeatChanges = false,
}: {
  fail?: boolean;
  failSeatChanges?: boolean;
} = {}): RecordingPaymentProvider {
  const checkouts: CheckoutRequest[] = [];
  const seatChanges: SeatChange[] = [];
  const portals: PortalRequest[] = [];
  const secret = "stand-in-webhook-secret";
  const provider: RecordingPaymentProvider = {
    checkouts,
    seatChanges,
    portals,
    account: { nextBill: null, invoices: [] },
    headers: () => new Headers({ [STAND_IN_SIGNATURE]: secret }),
    changeSubscription(subscriptionId, change) {
      const event: SubscriptionChange = {
        kind: "subscription_changed",
        subscriptionId,
        period: null,
        endsAt: null,
        at: new Date(),
        ...change,
      };
      return JSON.stringify(event);
    },
    async openPortal(request) {
      if (fail) return { ok: false, reason: "stand_in_failed" };
      if (!request.subscriptionId && PLAN_FLOWS.includes(request.flow)) return { ok: false, reason: "no_subscription" };
      portals.push(request);
      return { ok: true, url: `https://payments.stand-in.test/portal/${request.flow}/${portals.length}` };
    },
    async readAccount() {
      return provider.account === "unavailable"
        ? { ok: false, reason: "stand_in_failed" }
        : { ok: true, account: provider.account };
    },
    complete(index = checkouts.length - 1, ids: { customerId?: string; subscriptionId?: string } = {}): string {
      const checkout = checkouts[index];
      const name = `${checkout.orgId}_${index + 1}`;
      const event: PaymentEvent = {
        kind: "checkout_completed",
        orgId: checkout.orgId,
        checkoutId: `stand_in_checkout_${name}`,
        customerId: ids.customerId ?? ("id" in checkout.customer ? checkout.customer.id : `stand_in_customer_${name}`),
        subscriptionId: ids.subscriptionId ?? `stand_in_subscription_${name}`,
        period: checkout.period,
        foundingDiscount: checkout.foundingDiscount !== null,
        seats: checkout.seats,
      };
      return JSON.stringify(event);
    },
    async startCheckout(request: CheckoutRequest): Promise<CheckoutStarted> {
      if (fail) return { ok: false, reason: "stand_in_failed" };
      checkouts.push(request);
      return {
        ok: true,
        checkoutId: `stand_in_checkout_${checkouts.length}`,
        url: `https://payments.stand-in.test/checkout/${checkouts.length}`,
      };
    },
    async readEvent(body: string, headers: Headers): Promise<EventReading> {
      if (headers.get(STAND_IN_SIGNATURE) !== secret) return { ok: false };
      const event = JSON.parse(body) as PaymentEvent;
      if (event.kind === "subscription_changed")
        return {
          ok: true,
          event: { ...event, at: new Date(event.at), endsAt: event.endsAt && new Date(event.endsAt) },
        };
      return { ok: true, event };
    },
    async changeSeats(change: SeatChange): Promise<SeatsChanged> {
      if (failSeatChanges) return { ok: false, reason: "stand_in_failed" };
      seatChanges.push(change);
      return { ok: true };
    },
  };
  return provider;
}
