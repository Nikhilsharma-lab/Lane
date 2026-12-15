/**
 * #206/#207/#627: what one item says in a Slack DM. Plain text, one item per DM, and exactly one link: the Request. A
 * Needs-you item's words match its Inbox row (`src/components/inbox/needs-you-copy.ts`) and say what to do; any other
 * item says what happened as its Inbox row does, with the comment's or mention's text or the Concern's reason. Email
 * is a digest of items instead (#626, `email-digest.ts`). Pure.
 */
import type { DigestItem } from "./email-digest";
import type { NeedsYouItem } from "./inbox-read-model";
import { plannedDay } from "./dates";
import { requestCodeOrNull } from "./request-code";

export type DeliveryMessageCopy = { subject: string; text: string; link: string };

/** A Concern's reason or a review's question, as a message gives it under what happened. */
export const reviewDetailLine = (concern: boolean, detail: string) => `${concern ? "Concern" : "Question"}: ${detail}`;

/** What happened, in a message's first words. */
function needsYouEvent(item: NeedsYouItem): string {
  switch (item.kind) {
    case "review":
      return "Waiting for your review";
    case "concern":
      return `${item.reviewerName?.trim() || "A Reviewer"} raised a concern`;
    case "record_release":
      return "Record the release";
    case "result_due":
      return `Result due ${item.dueDate ? plannedDay(item.dueDate) : "now"}`;
  }
}

function ask(item: NeedsYouItem): string {
  switch (item.kind) {
    case "review":
      return "You were asked to review this Request. Answer Looks good or Raise a concern before work starts.";
    case "concern":
      return "A Reviewer raised a concern on your Request. Read it before work starts.";
    case "record_release":
      return "This Request has been Done for 3 days. Record the release once it is live, so the result can be measured.";
    case "result_due":
      return "The measurement window has ended. Record the result and close the Request.";
  }
}

/** Slack reads `&`, `<` and `>` as markup (links, mentions); people's words must stay words. */
const slackSafe = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** Spec #620's footer, the last line of every DM. */
const footer = (workspaceName: string) =>
  slackSafe(`To change what Lane sends you about ${workspaceName}, open Settings, Notifications in Lane.`);

/**
 * A Needs-you item as a Slack DM (#207): there is no subject, so the DM opens with it, and what people wrote is escaped
 * for Slack. One item and exactly one link, the Request.
 */
export function deliveryMessage(
  item: NeedsYouItem,
  { appUrl, workspaceName }: { appUrl: string; workspaceName: string },
): DeliveryMessageCopy {
  const code = requestCodeOrNull(item.requestNumber ?? undefined);
  const name = item.reframedProblem?.trim() || item.requestTitle?.trim() || "Untitled Request";
  const requestLine = code ? `${code} · ${name}` : name;
  const link = `${appUrl}/requests/${item.requestId}`;
  const detail = item.detail?.trim();
  const subject = `${needsYouEvent(item)}: ${requestLine}`;
  const lines = [
    slackSafe(subject),
    "",
    ask(item),
    ...(detail ? ["", slackSafe(reviewDetailLine(item.kind === "concern", detail))] : []),
    "",
    `Open the Request: ${link}`,
    "",
    footer(workspaceName),
  ];
  return { subject, text: lines.join("\n"), link };
}

/**
 * Any due item as a Slack DM (#627): a Needs-you item as `deliveryMessage` says it; anything else opens with what
 * happened and the Request, then each detail (a comment's text, already cut to 280 characters, or a Concern's reason)
 * as its own paragraph, the Request's link and the footer. What people wrote is escaped for Slack.
 */
export function slackMessage(
  item: DigestItem,
  options: { appUrl: string; workspaceName: string },
): DeliveryMessageCopy {
  if (item.needsYouItem) return deliveryMessage(item.needsYouItem, options);
  const link = `${options.appUrl}/requests/${item.requestId}`;
  const subject = `${item.event}: ${item.requestLine}`;
  const lines = [
    slackSafe(subject),
    ...item.details.flatMap((detail) => ["", slackSafe(detail)]),
    "",
    `Open the Request: ${link}`,
    "",
    footer(options.workspaceName),
  ];
  return { subject, text: lines.join("\n"), link };
}
