"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { guardCanChange } from "@/lib/auth-guard";
import { setStandardMetricSwitch as saveSwitch } from "@/lib/standard-metric-switches";
import { STANDARD_METRIC_KEYS } from "@/lib/standard-metrics";

const switchSchema = z.object({ key: z.enum(STANDARD_METRIC_KEYS), on: z.boolean() });

/**
 * #531 Settings → Metrics' Standard metric switches (#510): one switch, for the signed-in person in the page's
 * workspace, saved at once. Off hides that Standard metric from their own metric popup there and changes nothing
 * else. Members and Admins only, as only they are offered Standard metrics. The workspace comes from the page; the
 * person and role only from the session.
 */
export async function setStandardMetricSwitch(
  data: { key: string; on: boolean },
  context: { orgId: string },
): Promise<{ ok: true } | { error: string; sessionExpired?: true }> {
  const parsed = switchSchema.safeParse(data);
  if (!parsed.success) return { error: "Choose a Standard metric to switch on or off." };
  const auth = await guardCanChange(context.orgId, "You can’t choose Standard metrics in this workspace.");
  if ("error" in auth) return auth;
  try {
    await saveSwitch(auth, parsed.data.key, parsed.data.on);
  } catch (error) {
    console.error("[settings] Standard metric switch failed:", error);
    return { error: "The switch couldn’t be saved. Try again." };
  }
  revalidatePath("/settings/metrics");
  return { ok: true };
}
