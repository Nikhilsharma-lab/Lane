/**
 * Plan item 2.7: what a notification row says. Line 1 names the Request by
 * its saved code and the title its submitter typed ("LAN-12 · Delivery date on
 * checkout", #284), as the Requests list does; line 2 is the event with "Done" as a
 * status, and the accessible name joins them with the local time and ends in
 * "unread" only for unread rows. The read toggle names the same Request, so each
 * row's toggle is told apart. Pure, so the view and the tests share it.
 */

import { formatRequestCode } from "./request-code";
import { REQUEST_CLOSED_DETAIL } from "./inbox-read-model";

export type NotificationCopyInput = {
  type: string;
  actorName: string | null;
  requestTitle: string | null;
  requestNumber: number | null;
  reframedProblem: string | null;
  readAt: string | null;
  /** A reviewer's question, or the reason for a concern. A Closed item's says how it closed; a comment's is its id. */
  detail?: string | null;
};

export type NotificationRowCopy = {
  /** Line 1: the Request, or the invite sentence. */
  primary: string;
  /** Line 2 without the time; null for an invite. */
  secondary: string | null;
  /** The review question or concern reason; null when there is none. */
  detail: string | null;
  /** The row button's accessible name. */
  name: string;
  /** The read toggle's accessible name, naming the row's Request ("Mark LAN-12 read"). */
  toggle: string;
};

const ACTOR_FALLBACK = "Someone";

/** The kinds whose stored detail is Lane's own value, not words someone wrote. */
const DETAIL_NOT_WORDS = new Set(["request_closed", "comment_added", "mentioned"]);

/** The saved code, or null where formatRequestCode would throw (an unnumbered Request, column default 0). */
function requestCode(requestNumber: number | null) {
  try {
    return requestNumber ? formatRequestCode(requestNumber) : null;
  } catch {
    return null;
  }
}

/** The event line for a Request row; null for an invite, which has no second line. `detail` says how a Request closed. */
export function notificationEvent(type: string, actor: string, detail?: string | null): string | null {
  switch (type) {
    case "comment_added":
      return `${actor} commented`;
    case "request_picked_up":
      return `${actor} picked it up`;
    case "request_done":
      return `${actor} marked it Done`;
    case "review_requested":
      return `${actor} asked you to review`;
    case "review_looks_good":
      return `${actor} said it looks good`;
    case "review_concern":
      return `${actor} raised a concern`;
    case "review_reset":
      return `${actor} changed it. Please review again`;
    // Design reviews retired on 2026-10-18; existing rows keep a neutral past tense.
    case "review_responded":
      return `${actor} responded to your review`;
    case "release_recorded":
      return `${actor} recorded the release`;
    case "request_closed":
      return detail === REQUEST_CLOSED_DETAIL.exception ? `${actor} closed it without a result` : `${actor} closed it`;
    case "handed_over":
      return `${actor} handed this Request to you`;
    case "taken_on":
      return `${actor} took it on`;
    case "guest_submitted":
      return "A Guest submitted a Request";
    case "mentioned":
      return `${actor} mentioned you`;
    case "invite_accepted":
      return null;
    default:
      return `${actor} updated it`;
  }
}

export function notificationRow(item: NotificationCopyInput, time?: string): NotificationRowCopy {
  const actor = item.actorName?.trim() || ACTOR_FALLBACK;
  const code = requestCode(item.requestNumber) ?? "Request";
  const subject = item.requestTitle?.trim() || item.reframedProblem?.trim() || null;
  const primary =
    item.type === "invite_accepted" ? `${actor} accepted your invite` : subject ? `${code} · ${subject}` : code;
  const secondary = notificationEvent(item.type, actor, item.detail);
  // A Closed item's detail is how it closed, which the event line already says; a comment's or a mention's is the
  // comment's id (#626), which delivery reads the comment by. Neither is words to show.
  const detail = DETAIL_NOT_WORDS.has(item.type) ? null : item.detail?.trim() || null;
  const name = [primary, secondary, detail, time, item.readAt ? null : "unread"].filter(Boolean).join(", ");
  const target =
    item.type === "invite_accepted" ? `${actor}’s invite` : (requestCode(item.requestNumber) ?? "this item");
  const toggle = `Mark ${target} ${item.readAt ? "unread" : "read"}`;
  return { primary, secondary, detail, name, toggle };
}
