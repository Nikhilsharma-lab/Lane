import { readRequestJourneyFor } from "@/lib/data/request-journey";
import { authorizeReadRoute, json } from "../../../_lib/read-route";

/**
 * GET /api/requests/[id]/journey?org= (decision 8.15): the Request page's Journey, its release and outcome. A read
 * route, not a Server Action: Next sends Server Actions one at a time, so this read, sent as the page opens, would
 * hold a Subscribe or a Priority pressed then behind it. A Request this person may not see (another workspace's, a
 * malformed id) answers 404.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const access = await authorizeReadRoute(request);
  if (!access.ok) return access.response;

  try {
    const { id } = await params;
    const journey = await readRequestJourneyFor(access.auth, id);
    if (!journey) return json({ error: "Request unavailable." }, { status: 404 });
    return json(journey);
  } catch (error) {
    console.error("[api/requests/id/journey] read failed", {
      kind: error instanceof Error ? error.name : "UnknownError",
    });
    return json({ error: "Couldn’t load the journey. Try again." }, { status: 500 });
  }
}
