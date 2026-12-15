import "server-only";

import { createHash } from "node:crypto";
import { and, eq, inArray, isNull } from "drizzle-orm";

import { afterResponse } from "./after-response";
import { db, deliveryLog, member, notifications, organizations, requestAgreements, requests } from "@/db";
import { settingsHref } from "@/components/settings/settings-catalog";
import { slackMessage } from "./delivery-message";
import { digestDueAt, digestMessage, digestOf, type DigestItem } from "./email-digest";
import { emailPause, type EmailPause } from "./email-pause";
import { appOrigin, emailCutoff, emailDelivery, slackDelivery, type SlackDelivery } from "./feature-switches";
import { emailGateOf, type EmailGate } from "./inbox-email-gate";
import type { NeedsYouKind } from "./inbox-read-model";
import {
  idempotencyKeyOf,
  recordingMessenger,
  resendMessenger,
  slackMessenger,
  type Messenger,
  type SendResult,
} from "./messenger";
import { deliveryPeople, dueItems, type DeliveryPerson } from "./notification-due-items";
import type { Reviewer } from "./request-reviewer-rules";
import { requesterColumn } from "./request-journey-sql";
import { slackTokenFor } from "./slack-connection";
import { unsubscribeLinks } from "./unsubscribe";

/**
 * The one delivery module (#206, #207; the email digest, #626 of spec #620). It sends a person's due items
 * (`notification-due-items.ts`) outside Lane, and the delivery log holds each person's item once, so nothing is sent
 * twice however often delivery runs.
 *
 * **Email is a digest** (`deliverDigests`, run for every workspace by the digest job, `runDigestDelivery`): one email
 * listing a person's due items, sent once it is due (`email-digest.ts`). Every listed item, and every item the
 * 20-item cap leaves out, is claimed in the log before the send, and a failed send releases them all. Nothing that
 * became an item before the cut-off (`LANE_EMAIL_CUTOFF`) is ever emailed. Auth email first (#358): while Inbox
 * email really sends and Resend has refused a send that day, digests hold, unclaimed, until the pause ends
 * (`inbox-email-gate.ts`).
 *
 * **Slack DM is real time** (#207, #627): someone who chose Slack DM in a workspace whose Slack is connected gets each
 * due item as its own DM, by the same rules as email: what an action caused right after its response
 * (`deliverAfterResponse`), the rest (Record the release, Result due, anything an action's DM missed) from the digest
 * job's run. An item Slack can't reach them with joins their email digest, waiting from its own time; both channels
 * share its log key, so it never goes both ways. Nothing reaches Slack while `LANE_SLACK_DELIVERY` is off.
 */

export const ACTION_KINDS: readonly NeedsYouKind[] = ["review", "concern"];

export type DeliveryRun = {
  now: Date;
  /** Defaults to the switches' choice: Resend when Email delivery is on, otherwise the recording stand-in. */
  messenger: Messenger;
  /** The origin delivered links point at. */
  appUrl: string;
  /** The Slack switch (#207). While it is off, nobody gets a Slack DM and nothing reads a Slack token. */
  slack: SlackDelivery;
  /** The Slack DM messenger for a connected workspace's bot token. */
  slackMessenger: (token: string) => Messenger;
  /** Auth email first (#358): read only while `messenger` really sends. Defaults to the KV-backed pause. */
  emailPause: EmailPause;
  /** Nothing that became an item before this is ever emailed (#626). Defaults to `LANE_EMAIL_CUTOFF`. */
  cutoff: Date | null;
};

/** Totals only: no person, address or item ever leaves this module in a report. */
export type DeliveryReport = { sent: number; skipped: number; failed: number };

/** The messenger the switches choose for this run. A new stand-in each run, so nothing piles up in memory. */
export function switchedMessenger(): Messenger {
  const email = emailDelivery();
  return email.on ? resendMessenger({ apiKey: email.apiKey, from: email.from }) : recordingMessenger();
}

/** One run's settled options, with its Email gate. */
type Settled = DeliveryRun & { email: EmailGate };

const runOf = (run: Partial<DeliveryRun> = {}): Settled => {
  const defaulted: DeliveryRun = {
    now: run.now ?? new Date(),
    messenger: run.messenger ?? switchedMessenger(),
    appUrl: run.appUrl ?? appOrigin(),
    slack: run.slack ?? slackDelivery(),
    slackMessenger: run.slackMessenger ?? ((token) => slackMessenger({ token })),
    emailPause: run.emailPause ?? emailPause,
    cutoff: run.cutoff === undefined ? emailCutoff() : run.cutoff,
  };
  return { ...defaulted, email: emailGateOf(defaulted) };
};

const emptyReport = (): DeliveryReport => ({ sent: 0, skipped: 0, failed: 0 });

async function workspaceNameOf(orgId: string): Promise<string> {
  const [row] = await db.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, orgId));
  return row?.name ?? "your workspace";
}

/** Counts one send's result into the report: a repeat or a held message is skipped. `failure` names it in the log. */
function tally(report: DeliveryReport, result: SendResult | "already" | "held", failure: string) {
  if (result === "already" || result === "held") report.skipped++;
  else if (result.ok) report.sent++;
  else {
    report.failed++;
    console.error(`[inbox-delivery] ${failure}: ${result.reason}`);
  }
}

/** Claims these items for one message. All or none: a run that finds any already claimed leaves them all. */
async function claim(
  orgId: string,
  person: DeliveryPerson,
  items: readonly DigestItem[],
  channel: "email" | "slack",
  run: Settled,
) {
  const claimed = await db
    .insert(deliveryLog)
    .values(
      items.map((item) => ({
        orgId,
        userId: person.userId,
        requestId: item.requestId,
        itemKey: item.key,
        channel,
        outcome: run.messenger.outcome,
        sentAt: run.now,
      })),
    )
    .onConflictDoNothing()
    .returning({ id: deliveryLog.id });
  const ids = claimed.map((row) => row.id);
  if (ids.length === items.length) return ids;
  await release(ids);
  return null;
}

async function release(ids: string[]) {
  if (ids.length) await db.delete(deliveryLog).where(inArray(deliveryLog.id, ids));
}

/**
 * One person's email digest, once it is due: their items from before the cut-off left out, Needs you first, at most
 * 20 listed, every item claimed before the send and released if it fails.
 */
async function sendDigest(
  orgId: string,
  person: DeliveryPerson,
  items: readonly DigestItem[],
  workspace: string,
  run: Settled,
  report: DeliveryReport,
) {
  const due = run.cutoff ? items.filter((item) => item.at >= run.cutoff!) : items;
  const dueAt = digestDueAt(due);
  if (!dueAt || run.now < dueAt) return;
  if (await run.email.held()) {
    report.skipped++;
    return;
  }
  const digest = digestOf(due);
  const unsubscribe = unsubscribeLinks({ orgId, userId: person.userId }, { appUrl: run.appUrl });
  const message = digestMessage(digest, {
    workspace,
    address: person.email,
    links: {
      appUrl: run.appUrl,
      settings: `${run.appUrl}${settingsHref("notifications")}`,
      unsubscribe: unsubscribe.page,
    },
  });
  const ids = await claim(orgId, person, due, "email", run);
  if (!ids) {
    report.skipped++;
    return;
  }
  const keys = due.map((item) => item.key).sort();
  const result = await run.messenger.send({
    channel: "email",
    to: person.email,
    subject: message.subject,
    text: message.text,
    idempotencyKey: idempotencyKeyOf(
      orgId,
      person.userId,
      `digest:${createHash("sha256").update(keys.join("\n")).digest("hex")}`,
    ),
    headers: unsubscribe.headers,
  });
  if (!result.ok) await release(ids);
  await run.email.settle(result);
  tally(report, result, "digest failed");
}

/**
 * Sends each due item as its own Slack DM (#207, #627). Returns the items that must go by email instead: the ones
 * Slack can't reach the person with, which keep their own time, so their digest's wait counts from it. A passing Slack
 * failure releases its item for a later run on Slack.
 */
async function sendBySlack(
  orgId: string,
  person: DeliveryPerson,
  items: readonly DigestItem[],
  slackDm: Messenger,
  workspaceName: string,
  run: Settled,
  report: DeliveryReport,
): Promise<DigestItem[]> {
  const byEmail: DigestItem[] = [];
  for (const item of items) {
    const copy = slackMessage(item, { appUrl: run.appUrl, workspaceName });
    const ids = await claim(orgId, person, [item], "slack", { ...run, messenger: slackDm });
    if (!ids) {
      report.skipped++;
      continue;
    }
    const result = await slackDm.send({
      channel: "slack",
      to: person.email,
      subject: copy.subject,
      text: copy.text,
      idempotencyKey: idempotencyKeyOf(orgId, person.userId, item.key),
    });
    if (!result.ok) await release(ids);
    if (!result.ok && result.useEmail) {
      console.error(`[inbox-delivery] Slack DM not possible, sending by email: ${result.reason}`);
      byEmail.push(item);
      continue;
    }
    tally(report, result, "Slack DM failed");
  }
  return byEmail;
}

/** The workspace's Slack DM messenger while Slack is connected; null otherwise, or when nobody chose Slack DM. */
async function slackDmFor(
  orgId: string,
  people: readonly DeliveryPerson[],
  run: DeliveryRun,
): Promise<Messenger | null> {
  if (!people.some((person) => person.where === "slack")) return null;
  const token = await slackTokenFor(orgId, run.slack);
  return token ? run.slackMessenger(token) : null;
}

/**
 * Every due digest in one workspace, and its Slack DMs: each person who chose Slack DM while Slack is connected gets
 * their due items by DM at once; everyone else, and anything Slack can't reach, goes in their email digest once it is
 * due. Safe to run as often as you like: nothing goes twice.
 */
export async function deliverDigests(orgId: string, run?: Partial<DeliveryRun>): Promise<DeliveryReport> {
  const report = emptyReport();
  await digestsIn(orgId, runOf(run), report);
  return report;
}

async function digestsIn(orgId: string, run: Settled, report: DeliveryReport) {
  const people = (await deliveryPeople(orgId)).filter((person) => person.where !== "off");
  if (!people.length) return;
  const [workspace, slackDm] = await Promise.all([workspaceNameOf(orgId), slackDmFor(orgId, people, run)]);
  for (const person of people) {
    const items = await dueItems(orgId, person, run);
    const byEmail =
      person.where === "slack" && slackDm
        ? await sendBySlack(orgId, person, items, slackDm, workspace, run, report)
        : items;
    await sendDigest(orgId, person, byEmail, workspace, run, report);
  }
}

/**
 * The email digest job (#613, #626): every workspace's due digests, run every few minutes once the schedule is on
 * (#628). A workspace that fails is left for the next run.
 */
export async function runDigestDelivery(run?: Partial<DeliveryRun>): Promise<DeliveryReport> {
  const settled = runOf(run);
  const report = emptyReport();
  const workspaces = await db.selectDistinct({ orgId: member.organizationId }).from(member);
  for (const { orgId } of workspaces) {
    try {
      await digestsIn(orgId, settled, report);
    } catch (error) {
      report.failed++;
      console.error(
        `[inbox-delivery] digest run skipped a workspace: ${error instanceof Error ? error.name : "error"}`,
      );
    }
  }
  return report;
}

/**
 * Who an action on these Requests may owe a DM: each one's Requester and member Reviewers (the Needs-you items an
 * action causes), and everyone holding an unread stored item about it. `dueItems` decides what each of them is owed.
 */
async function peopleOwed(orgId: string, requestIds: readonly string[]): Promise<string[]> {
  const [owners, unread] = await Promise.all([
    db
      .select({ requester: requesterColumn, reviewers: requestAgreements.reviewers })
      .from(requests)
      .leftJoin(
        requestAgreements,
        and(eq(requestAgreements.requestId, requests.id), eq(requestAgreements.orgId, requests.orgId)),
      )
      .where(and(eq(requests.orgId, orgId), inArray(requests.id, [...requestIds]))),
    db
      .selectDistinct({ userId: notifications.userId })
      .from(notifications)
      .where(
        and(
          eq(notifications.orgId, orgId),
          inArray(notifications.requestId, [...requestIds]),
          isNull(notifications.readAt),
        ),
      ),
  ]);
  const people = owners.flatMap((row) => [
    row.requester,
    ...((row.reviewers ?? []) as Reviewer[]).flatMap((r) => (r.nominee.kind === "member" ? [r.nominee.userId] : [])),
  ]);
  return [...new Set([...people, ...unread.map((row) => row.userId)])];
}

/**
 * The items an action on these Requests just caused, as one Slack DM each, right away (#627), for everyone who chose
 * Slack DM while Slack is connected: mentions, the Needs-you items an action causes (a review asked, a Concern) and,
 * for people with All activity on, the other activity, all by the same rules as email (`dueItems`). Record the release
 * and Result due are caused by time, so they go from the digest job's run. What Slack can't reach someone with waits
 * for their email digest. Safe to call after any change: only items not yet in the log go.
 */
export async function deliverRequestDms(
  target: { orgId: string; requestIds: readonly string[] },
  run?: Partial<DeliveryRun>,
): Promise<DeliveryReport> {
  const settled = runOf(run);
  const report = emptyReport();
  if (!target.requestIds.length) return report;
  const owed = await peopleOwed(target.orgId, target.requestIds);
  const people = (await deliveryPeople(target.orgId, owed)).filter((person) => person.where === "slack");
  const slackDm = await slackDmFor(target.orgId, people, settled);
  if (!slackDm) return report;
  const workspace = await workspaceNameOf(target.orgId);
  for (const requestId of target.requestIds)
    for (const person of people) {
      const items = (await dueItems(target.orgId, person, settled, { requestId })).filter(
        (item) => !item.needsYouItem || ACTION_KINDS.includes(item.needsYouItem.kind),
      );
      await sendBySlack(target.orgId, person, items, slackDm, workspace, settled, report);
    }
  return report;
}

/**
 * Schedules the Slack DMs an action on these Requests caused for after the action's response, so the person acting
 * never waits. Outside a request (a script, a test) there is no response to wait for, and nothing is sent.
 */
export function deliverAfterResponse(target: { orgId: string; requestIds: readonly string[] }) {
  afterResponse("inbox-delivery", () => deliverRequestDms(target));
}
