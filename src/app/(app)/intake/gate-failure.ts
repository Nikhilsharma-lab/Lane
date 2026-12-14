import type { IntakeFailure } from "./actions";
import { OFFLINE_ANSWER, OFFLINE_LINE, SAVE_FAILED_TITLE, TEXT_KEPT } from "@/lib/failure-messages";

/** A failure the composer meets on its own side of the action: the call threw. */
export type ClientGateFailure = { code: "offline" | "unavailable"; message: string };
export type GateFailure = IntakeFailure | ClientGateFailure;

export type GateNotice = {
  tone: "warning" | "danger";
  title: string;
  body: string;
  /** Show the "Sign in again" link, which saves the draft before it leaves. */
  signIn: boolean;
  /** Shown under the Description, where focus goes, rather than at the foot of the form (#588's refusal). */
  atDescription?: true;
};

export const REVIEW_UNAVAILABLE_TITLE = "Lane’s AI can’t check this right now";
/** The unavailable notice's body, unless the failure is tied to a field. */
export const REVIEW_UNAVAILABLE_BODY = `Try again in a minute. ${TEXT_KEPT}`;
/** The gate's refusal of text no reasonable reader could understand (2026-12-12): nothing is signed or saved. */
export const UNCLEAR_TITLE = "Lane couldn’t tell what this is about";
export const UNCLEAR_BODY = `Say who has the problem and what goes wrong for them. Then review again. ${TEXT_KEPT}`;

/** Plan item 2.3: the action threw. Offline says so; anything else reads as the review being unavailable. */
export function thrownGateFailure(online: boolean): ClientGateFailure {
  return online
    ? { code: "unavailable", message: `${REVIEW_UNAVAILABLE_TITLE}. ${REVIEW_UNAVAILABLE_BODY}` }
    : { code: "offline", message: `${OFFLINE_ANSWER} ${TEXT_KEPT}` };
}

/**
 * Plan item 2.3: what the composer says when the AI gate does not finish. A
 * timeout, the spend cap, a provider error or limit, a malformed answer and a
 * throw while online all read the same way, because the person's next step is
 * the same. Lane's own review limit, being offline and an ended session are
 * different next steps, so they say so. Every message keeps the draft.
 */
export function gateFailureNotice(failure: GateFailure): GateNotice {
  switch (failure.code) {
    case "session_expired":
      return {
        tone: "danger",
        title: "Your session ended",
        body: `Sign in again to continue. ${TEXT_KEPT}`,
        signIn: true,
      };
    case "offline":
      return { tone: "warning", title: OFFLINE_LINE, body: failure.message, signIn: false };
    case "rate_limited":
      return { tone: "warning", title: "Review limit reached", body: failure.message, signIn: false };
    case "unclear":
      return { tone: "warning", title: UNCLEAR_TITLE, body: UNCLEAR_BODY, signIn: false, atDescription: true };
    case "billing_blocked":
      // #213: the Free Requests are used; the message says why and that an Admin needs to pay.
      return {
        tone: "warning",
        title: "An Admin needs to pay",
        body: `${failure.message} ${TEXT_KEPT}`,
        signIn: false,
      };
    case "save_failed":
      // #280: an Edit Request whose save was refused reopens on the step it was made from, saying so.
      return { tone: "danger", title: SAVE_FAILED_TITLE, body: failure.message, signIn: false };
    case "timeout":
    case "network":
    case "provider":
    case "malformed":
    case "unavailable":
      // A failure tied to a field (the Project check) keeps its own sentence.
      return {
        tone: "warning",
        title: REVIEW_UNAVAILABLE_TITLE,
        body: "field" in failure && failure.field ? failure.message : REVIEW_UNAVAILABLE_BODY,
        signIn: false,
      };
    default:
      return { tone: "danger", title: "Couldn’t check this Request", body: failure.message, signIn: false };
  }
}
