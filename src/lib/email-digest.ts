/**
 * #626 (spec #620, "The email digest" and "The email itself"): what a person's email digest holds, when it is due and
 * what it says. Pure: the delivery module (inbox-delivery.ts) finds each person's due items and sends; this module
 * decides the rest, so a run and the tests read the same rules.
 *
 * - **When.** The earlier of the oldest item's time plus 30 minutes and the oldest Needs-you or mention item's time
 *   plus 5 minutes. No timer is stored: each run works it out from the items.
 * - **Order and cap.** Needs you first, then the rest, each newest first, at most 20. The rest are left out, and the
 *   email says how many more are in the Inbox.
 * - **Words.** What happened is the Inbox row's words; a comment's or a mention's text comes with it, up to 280
 *   characters. Plain text, one link per item, then the footer's Settings and turn-off links.
 */
import { needsYouRow } from "@/components/inbox/needs-you-copy";
import { notificationRow } from "@/components/shell/notification-copy";
import { mentionedIds, mentionToken } from "./comment-mentions";
import { needsYouEvent } from "./delivery-message";
import type { NeedsYouItem } from "./inbox-read-model";

/** At most this many items are listed; the rest are only counted. */
export const DIGEST_LIMIT = 20;
/** A comment's or mention's text is cut to this many characters. */
export const DIGEST_TEXT_LIMIT = 280;

const MINUTE = 60_000;
/** Something that needs you, or a mention, waits this long; anything else waits `LATER`. */
export const DIGEST_WAIT = { soon: 5 * MINUTE, later: 30 * MINUTE } as const;

/** One item a digest can list. */
export type DigestItem = {
  /** The delivery log's key: `fyi:{notification id}`, or the Needs-you item's own key. */
  key: string;
  requestId: string;
  /** When it became an item: a stored item's time, or when a Needs-you item began needing the person. */
  at: Date;
  needsYou: boolean;
  /** Needs you, or a mention: due 5 minutes after it instead of 30. */
  soon: boolean;
  /** What happened, as the Inbox row says it. */
  event: string;
  /** The words a digest of this item alone opens its subject with. */
  subjectEvent: string;
  /** "LAN-12 · Search filters keep resetting". */
  requestLine: string;
  /** The comment's or mention's text, the review question, or the Concern's reason. */
  details: string[];
  /** The Needs-you item, for a Slack DM of it (#207). */
  needsYouItem?: NeedsYouItem;
};

/** A stored For-your-information item as delivery reads it, with the comment it came from, if any. */
export type StoredDigestItem = {
  id: string;
  type: string;
  requestId: string;
  createdAt: Date;
  actorName: string | null;
  requestTitle: string | null;
  requestNumber: number | null;
  reframedProblem: string | null;
  detail: string | null;
  /** The comment's body, for a comment or a mention, with the current names of the people it mentions. */
  comment: { body: string; names: Readonly<Record<string, string>> } | null;
};

/** A comment as one line of email: mentions by name, whitespace folded, cut to 280 characters. */
export function commentLine(body: string, names: Readonly<Record<string, string>>): string {
  let text = body;
  for (const id of mentionedIds(body)) text = text.replaceAll(mentionToken(id), `@${names[id] ?? "someone"}`);
  text = text.replace(/\s+/g, " ").trim();
  return text.length <= DIGEST_TEXT_LIMIT ? text : `${text.slice(0, DIGEST_TEXT_LIMIT - 1).trimEnd()}…`;
}

export function needsYouDigestItem(item: NeedsYouItem): DigestItem {
  const row = needsYouRow({ ...item, since: item.since.toISOString() });
  const detail = row.detail && (item.kind === "concern" ? `Concern: ${row.detail}` : `Question: ${row.detail}`);
  return {
    key: item.key,
    requestId: item.requestId,
    at: item.since,
    needsYou: true,
    soon: true,
    event: row.secondary,
    subjectEvent: needsYouEvent(item),
    requestLine: row.primary,
    details: detail ? [detail] : [],
    needsYouItem: item,
  };
}

export function storedDigestItem(item: StoredDigestItem): DigestItem {
  const row = notificationRow({ ...item, readAt: null });
  const event = row.secondary ?? row.primary;
  const details = [
    ...(item.comment ? [commentLine(item.comment.body, item.comment.names)] : []),
    ...(row.detail ? [item.type === "review_concern" ? `Concern: ${row.detail}` : row.detail] : []),
  ];
  return {
    key: `fyi:${item.id}`,
    requestId: item.requestId,
    at: item.createdAt,
    needsYou: false,
    soon: item.type === "mentioned",
    event,
    subjectEvent: event,
    requestLine: row.primary,
    details,
  };
}

/** When a digest of these items is due; null when there are none. */
export function digestDueAt(items: readonly DigestItem[]): Date | null {
  const times = items.map((item) => item.at.getTime() + (item.soon ? DIGEST_WAIT.soon : DIGEST_WAIT.later));
  return times.length ? new Date(Math.min(...times)) : null;
}

const newestFirst = (a: DigestItem, b: DigestItem) => b.at.getTime() - a.at.getTime() || a.key.localeCompare(b.key);

/** The items a digest lists, Needs you first and then the rest, each newest first, and the ones the cap leaves out. */
export function digestOf(items: readonly DigestItem[]): { listed: DigestItem[]; left: DigestItem[] } {
  const ordered = [
    ...items.filter((item) => item.needsYou).sort(newestFirst),
    ...items.filter((item) => !item.needsYou).sort(newestFirst),
  ];
  return { listed: ordered.slice(0, DIGEST_LIMIT), left: ordered.slice(DIGEST_LIMIT) };
}

export type DigestLinks = { appUrl: string; settings: string; unsubscribe: string };

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function subjectOf(items: readonly DigestItem[], workspace: string): string {
  if (items.length === 1) return `${items[0].subjectEvent}: ${items[0].requestLine}`;
  const needYou = items.filter((item) => item.needsYou).length;
  const others = items.length - needYou;
  if (!needYou) return `${items.length} updates in ${workspace}`;
  const need = plural(needYou, "needs you", "need you");
  return others
    ? `${need}, ${plural(others, "more update", "more updates")} in ${workspace}`
    : `${need} in ${workspace}`;
}

/** One item's lines: what happened, the Request, any text, and the Request's link. */
const itemLines = (item: DigestItem, appUrl: string) => [
  item.event,
  item.requestLine,
  ...item.details,
  `${appUrl}/requests/${item.requestId}`,
];

function section(title: string, items: readonly DigestItem[], appUrl: string): string[] {
  if (!items.length) return [];
  return [title, "", ...items.flatMap((item) => [...itemLines(item, appUrl), ""])];
}

/** The digest email: its subject counts every due item, and its body lists the ones `digestOf` kept. */
export function digestMessage(
  { listed, left }: { listed: readonly DigestItem[]; left: readonly DigestItem[] },
  { workspace, address, links }: { workspace: string; address: string; links: DigestLinks },
): { subject: string; text: string } {
  const lines = [
    workspace,
    "",
    ...section(
      "Needs you",
      listed.filter((item) => item.needsYou),
      links.appUrl,
    ),
    ...section(
      "For your information",
      listed.filter((item) => !item.needsYou),
      links.appUrl,
    ),
    ...(left.length ? [`And ${left.length} more in your Inbox: ${links.appUrl}/inbox`, ""] : []),
    `You’re getting this because notifications are on for ${workspace}. Lane sends them to ${address}.`,
    `Choose what you get: ${links.settings}`,
    `Turn off notifications from ${workspace}: ${links.unsubscribe}`,
  ];
  return { subject: subjectOf([...listed, ...left], workspace), text: lines.join("\n") };
}
