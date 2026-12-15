import { createHmac, timingSafeEqual } from "node:crypto";
import type { WorkspacePerson } from "./auth-guard";

/**
 * #625: the signed token in an email's turn-off link, naming the person and the workspace. It never expires and
 * nothing about it is stored. The key is separated by purpose, so the secret it shares signs nothing else this way.
 * Pure, so the e2e suite can sign a link with the app's secret; `unsubscribe.ts` is the app's way in.
 */
const mac = (body: string, secret: string) =>
  createHmac("sha256", `lane-unsubscribe\n${secret}`).update(body).digest("base64url");

/** `<payload>.<mac>`: the workspace and the person, signed. */
export function signUnsubscribeToken({ orgId, userId }: WorkspacePerson, secret: string): string {
  const body = Buffer.from(JSON.stringify({ orgId, userId })).toString("base64url");
  return `${body}.${mac(body, secret)}`;
}

/** The workspace and person a token was signed for, or null when it is forged, damaged or not a token at all. */
export function readUnsubscribeToken(token: string, secret: string): WorkspacePerson | null {
  const [body, signature, ...rest] = token.split(".");
  if (!body || !signature || rest.length) return null;
  const expected = Buffer.from(mac(body, secret));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Partial<WorkspacePerson>;
    if (typeof parsed.orgId !== "string" || typeof parsed.userId !== "string") return null;
    return { orgId: parsed.orgId, userId: parsed.userId };
  } catch {
    return null;
  }
}
