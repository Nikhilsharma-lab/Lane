import "server-only";

import { and, eq } from "drizzle-orm";

import { db, member, profiles, workspaces } from "@/db";
import type { WorkspacePerson } from "./auth-guard";
import { saveNotificationsAllowed } from "./delivery-preferences";
import { appOrigin, betterAuthServer } from "./feature-switches";
import { slackConnected } from "./slack-connection";
import { readUnsubscribeToken, signUnsubscribeToken } from "./unsubscribe-token";

/**
 * #625 (spec #620, "Unsubscribing"): the turn-off link in every notification email. The link carries a token the
 * server signed, naming the person and the workspace, with no expiry and nothing stored. Opening the page changes
 * nothing; confirming there, or the mail app's one-click POST (RFC 8058), sets Where to Off for that workspace only,
 * the same as switching Allow notifications off, so the return channel is kept. The token is the only identity
 * here: the page works signed out, and a signed-in session plays no part.
 */

/** The page an email's footer links to. */
export const UNSUBSCRIBE_PAGE = "/unsubscribe";
/** The address `List-Unsubscribe` names, which a mail app POSTs to with no page and no session. */
export const ONE_CLICK_UNSUBSCRIBE = "/api/unsubscribe";

/** The key is Better Auth's secret, separated by purpose, so there's no new name to set. Null while it's unset. */
function unsubscribeSecret(): string | null {
  const server = betterAuthServer();
  return server.on ? server.secret : null;
}

export type UnsubscribeLinks = {
  /** The confirm-first page, for the footer's "Turn off notifications from {workspace}" line. */
  page: string;
  /** The one-click address, also named in `List-Unsubscribe`. */
  oneClick: string;
  /** RFC 8058's two headers, for the email's send. */
  headers: { "List-Unsubscribe": string; "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" };
};

/**
 * For the digest (#626): one person's turn-off link in one workspace, and the headers that let their mail app's
 * own Unsubscribe button work in one click. Throws while Better Auth's secret is unset, as no link could be checked.
 */
export function unsubscribeLinks(
  person: WorkspacePerson,
  { appUrl = appOrigin(), secret = unsubscribeSecret() }: { appUrl?: string; secret?: string | null } = {},
): UnsubscribeLinks {
  if (!secret) throw new Error("[unsubscribe] BETTER_AUTH_SECRET is unset, so no unsubscribe link can be signed");
  const query = `?token=${encodeURIComponent(signUnsubscribeToken(person, secret))}`;
  const oneClick = `${appUrl}${ONE_CLICK_UNSUBSCRIBE}${query}`;
  return {
    page: `${appUrl}${UNSUBSCRIBE_PAGE}${query}`,
    oneClick,
    headers: { "List-Unsubscribe": `<${oneClick}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  };
}

/** What the page shows: the question, the answer once confirmed, a link that doesn't work, or a workspace left. */
export type UnsubscribeScreen =
  | { screen: "confirm"; token: string; workspace: string; address: string; slack: boolean }
  | { screen: "done"; workspace: string; address: string; slack: boolean }
  | { screen: "broken" }
  | { screen: "left"; workspace: string };

type Member = { person: WorkspacePerson; workspace: string; address: string; slack: boolean };
type NotMember = Extract<UnsubscribeScreen, { screen: "broken" | "left" }>;

/** The token's person and workspace as they are now, or the screen for a link that can't act. */
async function find(token: unknown): Promise<Member | NotMember> {
  const secret = unsubscribeSecret();
  const person = typeof token === "string" && secret ? readUnsubscribeToken(token, secret) : null;
  if (!person) return { screen: "broken" };
  const [[workspace], [profile], [membership]] = await Promise.all([
    db.select({ name: workspaces.name }).from(workspaces).where(eq(workspaces.id, person.orgId)),
    db.select({ email: profiles.email }).from(profiles).where(eq(profiles.id, person.userId)),
    db
      .select({ id: member.id })
      .from(member)
      .where(and(eq(member.organizationId, person.orgId), eq(member.userId, person.userId))),
  ]);
  if (!workspace || !profile) return { screen: "broken" };
  if (!membership) return { screen: "left", workspace: workspace.name };
  return { person, workspace: workspace.name, address: profile.email, slack: await slackConnected(person.orgId) };
}

/** Opening the link (`GET`): reads only, however often it's opened. */
export async function openUnsubscribe(token: unknown): Promise<UnsubscribeScreen> {
  const found = await find(token);
  if ("screen" in found) return found;
  const { workspace, address, slack } = found;
  return { screen: "confirm", token: token as string, workspace, address, slack };
}

/** Confirming, on the page or by the one-click POST: Off for the token's workspace, and nothing else. */
export async function confirmUnsubscribe(token: unknown, now = new Date()): Promise<UnsubscribeScreen> {
  const found = await find(token);
  if ("screen" in found) return found;
  await saveNotificationsAllowed(found.person, false, now);
  const { workspace, address, slack } = found;
  return { screen: "done", workspace, address, slack };
}
