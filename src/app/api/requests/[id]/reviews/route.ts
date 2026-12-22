import { readReviewsFor } from "@/lib/data/request-reviews";
import { authorizeReadRoute, json } from "../../../_lib/read-route";

/**
 * GET /api/requests/[id]/reviews?org= (decision 8.15): the Request's reviewers and what this person may do with them.
 * A read route, not a Server Action, so it never holds a save pressed as the page opens behind it. A Request this
 * person may not see answers 404.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const access = await authorizeReadRoute(request);
  if (!access.ok) return access.response;

  try {
    const { id } = await params;
    const reviews = await readReviewsFor(access.auth, id);
    if (!reviews) return json({ error: "Request unavailable." }, { status: 404 });
    return json(reviews);
  } catch (error) {
    console.error("[api/requests/id/reviews] read failed", {
      kind: error instanceof Error ? error.name : "UnknownError",
    });
    return json({ error: "Couldn’t load reviews. Try again." }, { status: 500 });
  }
}
