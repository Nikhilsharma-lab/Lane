/**
 * #206/#207: what one Needs-you item says in a Slack DM. Plain text, one item per DM, and exactly one link: the
 * Request. The words match the Inbox row (`src/components/inbox/needs-you-copy.ts`). Email is a digest of items
 * instead (#626, `email-digest.ts`), which opens a one-item digest's subject with `needsYouEvent`. Pure.
 */
import type { NeedsYouItem } from "./inbox-read-model";
import { plannedDay } from "./dates";
import { requestCodeOrNull } from "./request-code";

export type DeliveryMessageCopy = { subject: string; text: string; link: string };

/** What happened, in a message's first words. */
export function needsYouEvent(item: NeedsYouItem): string {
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

/**
 * A Slack DM (#207): there is no subject, so the DM opens with it, and what people wrote is escaped for Slack. One
 * item and exactly one link, the Request. The footer is spec #620's.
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
    ...(detail ? ["", slackSafe(item.kind === "concern" ? `Concern: ${detail}` : `Question: ${detail}`)] : []),
    "",
    `Open the Request: ${link}`,
    "",
    slackSafe(`To change what Lane sends you about ${workspaceName}, open Settings, Notifications in Lane.`),
  ];
  return { subject, text: lines.join("\n"), link };
}
