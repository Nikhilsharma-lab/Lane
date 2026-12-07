import { BillingAccountCard, type BillingAccountCardProps } from "@/components/settings/billing-account-card";
import { readBillingAccount } from "@/lib/billing-checkout";
import { readSeats } from "@/lib/billing-seats";
import { money } from "@/lib/billing-plan-rules";
import type { PlanState } from "@/lib/free-request-rules";
import { paymentProvider } from "@/lib/payment-provider";
import { zoneFreeDay } from "@/lib/dates";

export type AccountSeats = BillingAccountCardProps["seats"];

/**
 * Admins and Members on the live roster (Guests and Viewers are free; #215 counts them), or null when it can't be
 * read. Never rejects. The Billing section asks for it as soon as it starts and hands the answer down to the
 * streamed card.
 */
export async function seatsOf(orgId: string): Promise<AccountSeats> {
  try {
    const { adminsAndMembers, paid } = await readSeats({ orgId });
    return { adminsAndMembers, paid };
  } catch (error) {
    console.error("[billing] seats not counted:", error instanceof Error ? error.name : "unknown error");
    return null;
  }
}

async function accountOf(orgId: string): Promise<BillingAccountCardProps["account"]> {
  const provider = paymentProvider();
  if (!provider) return "unavailable";
  const account = await readBillingAccount({ orgId }, provider);
  if (!account) return "failed";
  return {
    nextBill: account.nextBill && {
      amount: money(account.nextBill.amountCents, account.nextBill.currency),
      on: zoneFreeDay(account.nextBill.on),
    },
    invoices: account.invoices.map((invoice) => ({
      id: invoice.id,
      number: invoice.number,
      issuedOn: zoneFreeDay(invoice.issuedAt),
      amount: money(invoice.amountCents, invoice.currency),
      status: invoice.status,
      url: invoice.url,
    })),
  };
}

/**
 * #216 Settings → Billing's seats and invoices, streamed after the page (the Settings page wraps it in Suspense):
 * the seats come live from the roster and the next bill and invoices from the payment provider, so neither holds up
 * the page. Only an Admin's Billing section renders it.
 */
export async function BillingAccount({
  orgId,
  planState,
  endsOn,
  seats: seatsRead,
}: {
  orgId: string;
  planState: PlanState;
  endsOn: string | null;
  seats: Promise<AccountSeats>;
}) {
  const [seats, account] = await Promise.all([seatsRead, accountOf(orgId)]);
  return <BillingAccountCard planState={planState} endsOn={endsOn} seats={seats} account={account} />;
}
