import type { Page, Request, Response } from "@playwright/test";
import { isPartRead } from "./request-part-read";

/** Passive transport metadata only; never changes reads, retains bodies, or records auth URLs. */
export async function observeJourneyReads(page: Page, orgId: string, requestId: string) {
  const startedAt = new Date().toISOString();
  const reads: { sequence: number; dispatchedAt: string; respondedAt?: string; status?: number }[] = [];
  const pending = new Map<Request, (typeof reads)[number]>();
  let count = 0;
  const onRequest = (request: Request) => {
    // Decision 8.15: GET /api/requests/[id]/journey, never a Server Action.
    if (!isPartRead(request, "journey", requestId, orgId)) return;
    const row = { sequence: ++count, dispatchedAt: new Date().toISOString() };
    if (reads.length < 64) {
      reads.push(row);
      pending.set(request, row);
    }
  };
  const onResponse = (response: Response) => {
    const row = pending.get(response.request());
    if (row) {
      row.respondedAt = new Date().toISOString();
      row.status = response.status();
      pending.delete(response.request());
    }
  };
  page.on("request", onRequest);
  page.on("response", onResponse);
  return {
    count: () => count,
    snapshot: () => ({
      route: "/api/requests/[id]/journey",
      requestId,
      orgId,
      startedAt,
      count,
      reads,
      scope: "Observed after initial detail readiness; initial navigation reads are not counted.",
    }),
    stop: () => {
      page.off("request", onRequest);
      page.off("response", onResponse);
    },
  };
}
