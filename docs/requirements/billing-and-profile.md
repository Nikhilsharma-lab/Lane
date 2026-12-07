# Billing and profile (§10, continued)

Part of `REQUIREMENTS.md`, which lists every part. Its scope rule applies here: only **Approved — current** is build authority.

### Free Requests (#195 item 5, #213, 2026-10-25, on the integration branch)

- Each new workspace gets 4 Free Requests with the whole product, any number of people and no time limit. Every
  Request created counts, deleted ones included; a follow-up Request counts; a Guest submission counts once a
  Member takes it on, not when it is filed. The database keeps the count (migration 0046), so no path skips it.
- The allowance belongs to the company email domain of the workspace's creator; for a personal email domain
  (Gmail, Outlook, iCloud and the like) it belongs to that one address (read without `+tags`, and for Gmail without
  dots). **Shared, decided 2026-10-26 (review of #195; supersedes "a later one gets none"):** every workspace with
  the same company domain shares its 4, so a second one gets whatever is left (the first used 1: the second gets 3);
  once all 4 are used, the second is told they were already used by another workspace. A personal address's 4 are
  likewise shared only by that person's workspaces. Filing the last one locks the shared allowance, so two workspaces
  can't both take it. A workspace's allowance is decided once, when Lane first sees the workspace
  (or, for workspaces Lane saw before 0046, when an Admin opens Billing or someone files while billing is enforced);
  if Lane can't find the creator it stays undecided and the workspace keeps its 4.
- Once they are used and there is no paid plan (or the plan lapsed), creating a new Request, a follow-up, or taking
  on a Guest submission is refused with the reason and "An Admin needs to pay"; a Guest can still file. Nothing
  else is blocked: everything filed keeps moving, releasing, closing and getting reminders, and nothing is deleted.
  The refusal comes before the AI review and again, under the workspace lock, when saving.
- Settings → Billing (Admins only) shows Free Requests left and why there are none. **All enforcement sits behind
  `LANE_BILLING_ENFORCED`, off by default:** while it is not `1`, Free Requests are counted and shown but no
  workspace is ever blocked, and Billing says Lane isn't charging yet. Switching enforcement on waits for Nikhil's
  approval (below).

### Paying for Lane (#195 item 5, #214, 2026-10-25, on the integration branch)

- One plan with all of Lane, priced per paid seat (Admins and Members, at least 3; Guests and Viewers are free).
  Settings → Billing shows yearly first, $30 per seat per month billed yearly, with monthly beside it at $36, and
  Enterprise as "Talk to us" (an email to Lane's support address). These prices are a starting point, checked again
  at launch.
- An Admin pays by card on the payment provider's hosted checkout page (Stripe Checkout) and comes back to Billing.
  The provider tells Lane by a signed event (`POST /api/billing/webhook`); only then is the workspace paying, and a
  paying workspace creates Requests beyond its Free Requests. Nobody but an Admin can start a checkout.
- **Founding discount:** the first 50 workspaces to pay get 40% off for two years from their first payment, shown
  against the list price. A workspace holds one of the 50 places while its checkout is open (up to 3 days after the
  page closes, so a late event from the provider still finds it) and for good once it pays with it; the database
  refuses a 51st. A founding workspace that pays again later gets only what is left of its two years.
- **Nothing can be paid until billing is switched on:** checkout is offered only while `LANE_BILLING_ENFORCED` is `1`
  and the Stripe names are set (`.env.example`). Until then Billing shows the prices and says Lane isn't charging yet,
  or that paying by card isn't available yet. Before switching on: ask about 10 target teams what they'd pay, move to
  Supabase Pro and Vercel Pro, and approve Stripe as an external service (`DEFERRED.md`).
- **Seats are counted, never by hand (#215, on the integration branch):** paid seats are the workspace's Admins and
  Members in its member list (§2), at least 3; Guests and Viewers are free. Billing keeps no list of its own, only the
  number the provider bills. A paying workspace's seats follow the member list: after every role change or removal in
  Settings → Members, and from page views at most every 10 minutes (so an accepted invitation or someone who left
  reaches the bill). An added seat is
  charged part-month from that day, straight away (for a yearly plan, the rest of the year); a removed seat, or a
  Member made a Viewer, lowers the next bill and nothing is refunded now. While `LANE_BILLING_ENFORCED` is `1`, an
  Admin confirms "This adds a paid seat" before inviting a Member or Admin or making a Guest or Viewer one, and the
  server refuses it without that confirmation; with the switch off nothing is asked and no seats are followed.

### Billing settings and lapsed plans (#195 item 5, #216, 2026-10-25, on the integration branch)

- Settings → Billing (Admins only; nobody else has the section) shows the plan, the paid seats (Admins and Members
  on the live roster, at least 3), the next bill, the Free Requests left and the latest 12 invoices, each opening on
  the payment provider's own page. Seats, next bill and invoices load after the page, so the provider never holds it up;
  if the provider can't be read, Billing says so and still shows the seats.
- An Admin changes the billing period, updates the card or cancels on the provider's hosted pages (Stripe's customer
  portal) and comes back to Billing. These are offered whenever there is a payment provider, even while billing
  enforcement is off, so a workspace that pays can always change or stop paying. A cancelled plan keeps paying until
  the end of its period; Billing shows the day it ends and offers to keep it.
- The provider tells Lane when the plan changes (signed subscription events at `POST /api/billing/webhook`). Unpaid or
  paused: the plan lapses and the Admin pays what's due by updating the card (no second checkout, which would bill
  twice). Cancelled for good: the plan lapses and paying again is a new checkout. A change older than the last one
  recorded, or for a plan the workspace no longer pays with, changes nothing. A payment still being retried keeps the
  plan paying.
- **A lapsed plan never holds the record hostage:** everything filed keeps working (picking up, comments, Done,
  releasing, closing) and Result due reminders still go out; nothing is deleted. Only creating new Requests waits for
  payment: new Requests, follow-ups and taking on a Guest submission (a Guest can still file). As with Free Requests,
  this is enforced only while `LANE_BILLING_ENFORCED` is `1`.

### Profile and theme

- Functional label changes do not change permissions.
- Theme offers System, Light, and Dark.
- Theme preference is browser-local under current scope.
- Night Studio is independently authored rather than mechanically inverted.

---
