import { loadRequestDetail } from "@/lib/data/requests";
import { loadRequestSidePanel } from "@/lib/data/request-side-panel";
import { callTimings } from "@/lib/request-timings";
import { authorizeReadRoute, json } from "../../_lib/read-route";

/**
 * GET /api/requests/[id]?org= (plan item 2.12): the Request peek on the list.
 * The same loader and guards as the Request page, so anyone in the workspace reads any
 * of its Requests (#665). A missing Request and one in another workspace
 * answer the same 404, as the page's "Request unavailable" does. Abortable, so
 * a held J on the list never queues reads in front of a mutation (decision
 * 8.15). Dates serialise as ISO strings. #265: timed as "Request preview". #635: the payload also carries the
 * side panel (the Requester's card, follow-ups and their other Requests), read beside it under the same `seeable`.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const timings = callTimings("Request preview");
  const access = await timings.time("session", () => authorizeReadRoute(request));
  if (!access.ok) return timings.respond(access.response);

  try {
    const { id } = await params;
    const [detail, sidePanel] = await timings.time("data", () =>
      Promise.all([loadRequestDetail(access.auth, id), loadRequestSidePanel(access.auth, id)]),
    );
    if (!detail) return timings.respond(json({ error: "This Request can’t be opened." }, { status: 404 }));
    return timings.respond(json({ ...detail, sidePanel }));
  } catch (error) {
    console.error("[api/requests/id] detail failed", { kind: error instanceof Error ? error.name : "UnknownError" });
    return timings.respond(json({ error: "This Request couldn’t be loaded. Try again." }, { status: 500 }));
  }
}
