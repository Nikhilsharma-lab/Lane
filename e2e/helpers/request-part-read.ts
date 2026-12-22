import type { Page, Request } from "@playwright/test";

/** The parts of a Request its page reads after it opens, each through its own GET read route (decision 8.15). */
export type RequestPart = "journey" | "same-problem" | "reviews";

/** Whether `request` is the page's read of one part of this Request, in this workspace. */
export function isPartRead(request: Request, part: RequestPart, requestId: string, orgId?: string) {
  if (request.method() !== "GET") return false;
  const url = new URL(request.url());
  return url.pathname === `/api/requests/${requestId}/${part}` && (!orgId || url.searchParams.get("org") === orgId);
}

/**
 * Holds the page's next read of one part of a Request until `release`, then sends it on unchanged, so a check can see
 * what the page shows before the read has answered. Only that read is held.
 */
export async function holdNextPartRead(page: Page, part: RequestPart, requestId: string) {
  const released = Promise.withResolvers<void>();
  const seen = Promise.withResolvers<void>();
  const sent = Promise.withResolvers<void>();
  let claimed = false;
  const handler: Parameters<Page["route"]>[1] = async (route) => {
    if (claimed || !isPartRead(route.request(), part, requestId)) return route.fallback();
    claimed = true;
    seen.resolve();
    await released.promise;
    await route.continue().finally(() => sent.resolve());
  };
  await page.route(`**/api/requests/${requestId}/${part}*`, handler);
  return {
    seen: seen.promise,
    // Its route stays, passing everything on: taking a route off can lose a request the page sends that moment.
    async release() {
      released.resolve();
      await sent.promise;
    },
  };
}
