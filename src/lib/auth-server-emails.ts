/**
 * #540: what one auth request's emails did, for Lane's server (auth-server.ts): every code and invitation goes
 * through `sendForRequest`, and a send that didn't go becomes the request's answer. Moved from auth-server.ts as
 * written.
 */
import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { sendAuthEmail, type AuthEmail } from "./auth-email";

/** Better Auth's code types, as the auth email's kinds. Email change is off, so it never asks for that one. */
export const CODE_KINDS = {
  "email-verification": "sign_up_code",
  "sign-in": "sign_in_code",
  "forget-password": "reset_code",
} as const;
export const isCodeType = (type: unknown): type is keyof typeof CODE_KINDS =>
  typeof type === "string" && Object.hasOwn(CODE_KINDS, type);

/**
 * Why an auth request's email didn't go, as the Lane code its answer carries (#369). The answer's message is Lane's
 * own copy; the screens show the copy for the code, never the message.
 */
type NotSent = "CODE_NOT_SENT" | "SIGN_UP_CODE_NOT_SENT" | "INVITATION_NOT_SENT" | "TOO_MANY_CODES";
export const NOT_SENT_STATUS = {
  CODE_NOT_SENT: "BAD_GATEWAY",
  SIGN_UP_CODE_NOT_SENT: "BAD_GATEWAY",
  INVITATION_NOT_SENT: "BAD_GATEWAY",
  TOO_MANY_CODES: "TOO_MANY_REQUESTS",
} as const;
/**
 * Why each email's failed send answers what it does. A sign-up code goes to an account that isn't confirmed yet,
 * which can't sign in by password, so its answer doesn't offer that.
 */
const NOT_SENT_FOR = {
  sign_up_code: "SIGN_UP_CODE_NOT_SENT",
  sign_in_code: "CODE_NOT_SENT",
  reset_code: "CODE_NOT_SENT",
  invitation: "INVITATION_NOT_SENT",
} as const satisfies Record<AuthEmail["kind"], NotSent>;

/**
 * What one auth request's emails did. Better Auth swallows anything a sender throws and answers success, so a sender
 * records here why its email didn't go, and `afterEndpoint` turns that into the request's answer. The route runs
 * every request in its own store, so concurrent requests never see each other's sends. `codeCounted` says the
 * request's code send was already counted against the address's limit before Better Auth made the code.
 */
type RequestEmails = { codeCounted: boolean; notSent?: NotSent };
export const requestEmails = new AsyncLocalStorage<RequestEmails>();

/** The first email that didn't go decides the answer. Outside a route request (an `auth.api` call) nothing is kept. */
export function noteNotSent(reason: NotSent) {
  const store = requestEmails.getStore();
  if (store && !store.notSent) store.notSent = reason;
}

/**
 * Sends one auth email through #358's sender and waits for it. A couldn't-send makes the request answer the
 * email's NOT_SENT_FOR code; sendAuthEmail has already logged it by kind and reason only. Never throws. Every code,
 * and every invitation, goes through here.
 */
export async function sendForRequest(email: AuthEmail): Promise<void> {
  const result = await sendAuthEmail(email);
  if (!result.ok) noteNotSent(NOT_SENT_FOR[email.kind]);
}
