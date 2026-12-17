/**
 * Spec #195 build plan, "Switches and env vars": the one module that reads the switches for paid and external
 * services. A switch is on only when its value is "1"; every one is off by default. No other code reads these
 * names from `process.env`.
 */
type Env = Record<string, string | undefined>;

export type EmailDelivery =
  | { on: true; apiKey: string; from: string }
  | { on: false; reason: "switched_off" | "missing_credentials" };

/**
 * #206 `LANE_EMAIL_DELIVERY` + `RESEND_API_KEY`, `LANE_EMAIL_FROM`. Off (or on without both credentials) means
 * the recording stand-in: nothing is sent and the delivery log records "would send".
 */
export function emailDelivery(env: Env = process.env): EmailDelivery {
  if (env.LANE_EMAIL_DELIVERY !== "1") return { on: false, reason: "switched_off" };
  const apiKey = env.RESEND_API_KEY?.trim();
  const from = env.LANE_EMAIL_FROM?.trim();
  if (!apiKey || !from) return { on: false, reason: "missing_credentials" };
  return { on: true, apiKey, from };
}

export type AuthEmailConfig = { configured: true; apiKey: string; from: string } | { configured: false };

/**
 * #358 auth email: `RESEND_API_KEY` (the one Resend account, shared with Inbox email) + `LANE_AUTH_EMAIL_FROM`.
 * Configured only when both are set. There is no on/off switch: once Better Auth is live, codes must always send.
 */
export function authEmail(env: Env = process.env): AuthEmailConfig {
  const apiKey = env.RESEND_API_KEY?.trim();
  const from = env.LANE_AUTH_EMAIL_FROM?.trim();
  return apiKey && from ? { configured: true, apiKey, from } : { configured: false };
}

/** An ISO time with its zone, such as 2027-01-04T09:00:00Z. */
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

/**
 * #626, #627 `LANE_NOTIFICATIONS_CUTOFF`: an ISO time with its zone. Nothing that became an Inbox item before it ever
 * leaves Lane, by email or Slack DM, so nobody's first notification is a backlog. The switch-on change (#628) sets it.
 * Null when it is unset or not such a time, and then nothing is sent at all: it never means "no cut-off".
 */
export function notificationsCutoff(env: Env = process.env): Date | null {
  const value = env.LANE_NOTIFICATIONS_CUTOFF?.trim();
  if (!value || !ISO_TIME.test(value)) return null;
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? null : at;
}

/** #206 `CRON_SECRET`: while unset, the email digest job (#626) refuses every call. */
export function cronSecret(env: Env = process.env): string | null {
  return env.CRON_SECRET?.trim() || null;
}

export type SlackDelivery =
  | { on: true; clientId: string; clientSecret: string; tokenKey: Buffer }
  | { on: false; reason: "switched_off" | "missing_credentials" };

/** A 32-byte key written as 64 hex characters or as base64; anything else is no key. */
function tokenKeyOf(text: string | undefined): Buffer | null {
  const value = text?.trim();
  if (!value) return null;
  const key = /^[0-9a-f]{64}$/i.test(value)
    ? Buffer.from(value, "hex")
    : /^[A-Za-z0-9+/_-]+={0,2}$/.test(value)
      ? Buffer.from(value, "base64")
      : null;
  return key?.length === 32 ? key : null;
}

/**
 * #207 `LANE_SLACK_DELIVERY` + `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, `LANE_SLACK_TOKEN_KEY`. Off (or on without
 * all three) means no Slack at all: no connect button, no Slack DM choice, no Slack traffic, and anyone who chose
 * Slack DM gets Email. Lane receives no requests from Slack (no events, no buttons), so it needs no signing secret.
 */
export function slackDelivery(env: Env = process.env): SlackDelivery {
  if (env.LANE_SLACK_DELIVERY !== "1") return { on: false, reason: "switched_off" };
  const clientId = env.SLACK_CLIENT_ID?.trim();
  const clientSecret = env.SLACK_CLIENT_SECRET?.trim();
  const tokenKey = tokenKeyOf(env.LANE_SLACK_TOKEN_KEY);
  if (!clientId || !clientSecret || !tokenKey) return { on: false, reason: "missing_credentials" };
  return { on: true, clientId, clientSecret, tokenKey };
}

/** Where delivered links point: the app's own origin, without a trailing slash. */
export function appOrigin(env: Env = process.env): string {
  return (env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000").replace(/\/+$/, "");
}

/**
 * #213 `LANE_BILLING_ENFORCED`. All billing enforcement sits behind this one switch, off by default: Free Requests
 * (and later seats) are counted and shown, but nothing is blocked. On, a workspace whose Free Requests are used
 * without a paid plan (or whose plan lapsed) can't create a new Request or take on a Guest submission.
 */
export function billingEnforced(env: Env = process.env): boolean {
  return env.LANE_BILLING_ENFORCED === "1";
}

export type StripeBilling =
  | {
      on: true;
      secretKey: string;
      webhookSecret: string;
      priceYearly: string;
      priceMonthly: string;
      foundingCoupon: string;
    }
  | { on: false; reason: "missing_credentials" };

/** The Stripe names #214 pays through. Every one is needed; with any missing there is no payment provider. */
export const STRIPE_NAMES = [
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "STRIPE_PRICE_YEARLY",
  "STRIPE_PRICE_MONTHLY",
  "STRIPE_FOUNDING_COUPON",
] as const;

/**
 * #214 `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_YEARLY`, `STRIPE_PRICE_MONTHLY`, `STRIPE_FOUNDING_COUPON`.
 * Without all five there is no payment provider: Settings → Billing says paying isn't available yet, and the billing
 * webhook refuses every call. Checkout is also offered only while billing is enforced (`billingEnforced`).
 */
export function stripeBilling(env: Env = process.env): StripeBilling {
  const [secretKey, webhookSecret, priceYearly, priceMonthly, foundingCoupon] = STRIPE_NAMES.map((name) =>
    env[name]?.trim(),
  );
  if (!secretKey || !webhookSecret || !priceYearly || !priceMonthly || !foundingCoupon)
    return { on: false, reason: "missing_credentials" };
  return { on: true, secretKey, webhookSecret, priceYearly, priceMonthly, foundingCoupon };
}

/**
 * #265 `LANE_SERVER_TIMING_HEADER`. On, every signed-in page and the Request preview's read route answer with a
 * Server-Timing header (step names and durations only), which a measuring browser reads. Off, the header is left
 * out. The one log line per render (src/lib/request-timings.ts) is written either way. On in staging and in
 * production while Lane's speed is being measured.
 */
export function serverTimingHeader(env: Env = process.env): boolean {
  return env.LANE_SERVER_TIMING_HEADER === "1";
}

export type BugReports = { on: true; token: string } | { on: false; reason: "switched_off" | "missing_credentials" };

/**
 * #637 `LANE_BUG_REPORTS` + `LANE_GITHUB_ISSUES_TOKEN` (#595): Bug reports file as issues in the private
 * `Nikhilsharma-lab/lane-bug-reports` repo. Off (or on without the token) means no Report a bug row and no bar
 * action, and both Server Actions refuse, so a stale page files nothing. The token is a Vercel Secret with its own
 * value in Lane and in Lane Staging; `.env.local` has none, so local runs file nothing.
 */
export function bugReports(env: Env = process.env): BugReports {
  if (env.LANE_BUG_REPORTS !== "1") return { on: false, reason: "switched_off" };
  const token = env.LANE_GITHUB_ISSUES_TOKEN?.trim();
  return token ? { on: true, token } : { on: false, reason: "missing_credentials" };
}

export type BetterAuthServer =
  | {
      on: true;
      secret: string;
      baseURL: string | undefined;
      google: { clientId: string; clientSecret: string } | null;
      turnstileSecretKey: string | undefined;
    }
  | { on: false };

/** The names #369's Better Auth server reads. Only the secret switches it on; src/lib/env.ts requires them all (#398). */
export const BETTER_AUTH_NAMES = [
  "BETTER_AUTH_SECRET",
  "BETTER_AUTH_URL",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "TURNSTILE_SECRET_KEY",
] as const;

/**
 * #369 `BETTER_AUTH_SECRET` + `BETTER_AUTH_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `TURNSTILE_SECRET_KEY`.
 * While the secret is unset or blank, `/api/auth/*` answers 404 and Better Auth is never built. Staging and
 * production have it since increment 6. Google is offered only with both of its names; without the Turnstile
 * secret every Turnstile-guarded call is refused.
 */
export function betterAuthServer(env: Env = process.env): BetterAuthServer {
  const read = (name: (typeof BETTER_AUTH_NAMES)[number]) => env[name]?.trim() || undefined;
  const secret = read("BETTER_AUTH_SECRET");
  if (!secret) return { on: false };
  const clientId = read("GOOGLE_CLIENT_ID");
  const clientSecret = read("GOOGLE_CLIENT_SECRET");
  return {
    on: true,
    secret,
    baseURL: read("BETTER_AUTH_URL"),
    google: clientId && clientSecret ? { clientId, clientSecret } : null,
    turnstileSecretKey: read("TURNSTILE_SECRET_KEY"),
  };
}
