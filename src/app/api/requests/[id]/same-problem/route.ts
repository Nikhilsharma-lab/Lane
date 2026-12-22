import { readSameProblemFor } from "@/lib/data/request-same-problem";
import { authorizeReadRoute, json } from "../../../_lib/read-route";

/**
 * GET /api/requests/[id]/same-problem?org= (#218, decision 8.15): "Iterations of this problem" and the Request's link
 * history, for every role (#665). A read route, not a Server Action, so it never holds a save pressed as the page
 * opens behind it. A Request this person may not see answers 404.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const access = await authorizeReadRoute(request);
  if (!access.ok) return access.response;

  try {
    const { id } = await params;
    const view = await readSameProblemFor(access.auth, id);
    if (!view) return json({ error: "Request unavailable." }, { status: 404 });
    return json(view);
  } catch (error) {
    console.error("[api/requests/id/same-problem] read failed", {
      kind: error instanceof Error ? error.name : "UnknownError",
    });
    return json({ error: "Couldn’t load the Iterations. Try again." }, { status: 500 });
  }
}
