import { createHash, timingSafeEqual } from "node:crypto";

import { cronSecret } from "@/lib/feature-switches";
import { runDigestDelivery } from "@/lib/inbox-delivery";

/**
 * #626: the email digest job (approved in #613). It sends every workspace's due email digests, and the Slack DMs of
 * Needs-you items that come with time (Record the release, Result due), through the delivery module. Vercel Cron calls
 * it with `Authorization: Bearer $CRON_SECRET`; while CRON_SECRET is unset it refuses every call. Nothing calls it
 * yet: its 5-minute schedule needs Vercel Pro, and the change that switches email on (#628) adds it to `vercel.json`.
 */
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "private, no-store" };
const hashOf = (value: string) => createHash("sha256").update(value).digest();

export async function GET(request: Request) {
  const secret = cronSecret();
  if (!secret)
    return Response.json({ error: "The email digest job is switched off." }, { status: 503, headers: NO_STORE });
  const given = request.headers.get("authorization") ?? "";
  if (!timingSafeEqual(hashOf(given), hashOf(`Bearer ${secret}`)))
    return Response.json({ error: "Unauthorized." }, { status: 401, headers: NO_STORE });
  const report = await runDigestDelivery();
  return Response.json(report, { headers: NO_STORE });
}
