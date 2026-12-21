import { isOffline } from "@/lib/connection-status";
import { SESSION_CHANGED, SESSION_ENDED } from "@/lib/failure-messages";
import { OfflineError } from "@/lib/offline-error";

/** The parts of a Request its page reads after it opens, each through its own GET read route. */
export type RequestPart = "journey" | "same-problem" | "reviews";

/**
 * Decision 8.15: the Request page's own reads (its Journey, Iterations of this problem and Reviewers) go through GET
 * read routes, never Server Actions. Next sends Server Actions one at a time, so a read sent as the page opens would
 * hold a Subscribe or a Priority pressed then behind it, and a reload could drop that save before it left the browser.
 *
 * Answers the route's body, or `{ error }` in Lane's own words (#260): a session that ended or moved, or `failed`.
 * Offline it sends nothing and throws `OfflineError`, as `callAction` does; a failed network throws too.
 */
export async function readRequestPart<T>(
  requestId: string,
  part: RequestPart,
  orgId: string,
  failed: string,
): Promise<T | { error: string }> {
  if (isOffline()) throw new OfflineError();
  const response = await fetch(
    `/api/requests/${encodeURIComponent(requestId)}/${part}?${new URLSearchParams({ org: orgId })}`,
    { headers: { Accept: "application/json" }, credentials: "same-origin" },
  );
  if (response.status === 401) return { error: SESSION_ENDED };
  if (response.status === 403) return { error: SESSION_CHANGED };
  if (!response.ok) return { error: failed };
  return (await response.json()) as T;
}
