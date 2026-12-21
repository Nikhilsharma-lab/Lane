import type { RequestJourneyView } from "@/lib/data/request-journey";
import type { ReviewsView } from "@/lib/data/request-reviews";
import type { SameProblemView } from "@/lib/data/request-same-problem";

/**
 * Decision 8.15: a Request page reads its Journey, Iterations of this problem and Reviewers through GET read routes.
 * Tests read them the same way, as whoever the test's faked session seam (`@/lib/session`) answers for, and get the
 * body: the part, or `{ error }` with the route's status.
 */
type Parts = { journey: RequestJourneyView; "same-problem": SameProblemView; reviews: ReviewsView };
export type PartAnswer<P extends keyof Parts> = Parts[P] | { error: string; status: number };

const routes = {
  journey: () => import("@/app/api/requests/[id]/journey/route"),
  "same-problem": () => import("@/app/api/requests/[id]/same-problem/route"),
  reviews: () => import("@/app/api/requests/[id]/reviews/route"),
};

export async function readPart<P extends keyof Parts>(
  part: P,
  requestId: string,
  orgId: string,
): Promise<PartAnswer<P>> {
  const { GET } = await routes[part]();
  const response = await GET(
    new Request(`http://lane.test/api/requests/${requestId}/${part}?${new URLSearchParams({ org: orgId })}`),
    { params: Promise.resolve({ id: requestId }) },
  );
  const body = await response.json();
  return response.ok ? body : { error: body.error, status: response.status };
}
