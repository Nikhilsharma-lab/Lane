/**
 * #622 (spec #620, decided in #612): the changes that make no Inbox item: edits, Reviewer changes, Same problem links,
 * Corrections and Follow-up Requests. Driven through the actions people use against the real test database; what's
 * asserted is what each person's Inbox holds. Shared setup is in inbox-events-fixtures.ts.
 */
import { describe, expect, it, vi } from "vitest";
import type { Session } from "@/lib/session";
import {
  ORG,
  connection,
  ADMIN,
  REQUESTER,
  TEAMMATE,
  REVIEWER,
  VIEWER,
  as,
  changeContext,
  doneRequest,
  openRequest,
  choose,
  recordRelease,
  close,
  askToReview,
  everyonesItems,
  setUpInboxEventsWorkspace,
} from "./inbox-events-fixtures";

const session = vi.hoisted((): Session => ({ userId: "ie_requester", orgId: "org_inbox_events", role: "member" }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/ai/triage", () => ({
  triageRequest: async () => ({
    ok: true,
    triage: { classification: "problem", reframedProblem: null, extractedSolution: null },
  }),
}));
vi.mock("@/lib/rate-limit", () => ({ checkAiRateLimit: async () => ({ allowed: true }) }));
vi.mock("@/lib/session", () => ({ readSession: async () => ({ ...session }) }));
setUpInboxEventsWorkspace(session);

describe("what makes no item", () => {
  it("edits, Reviewer changes and Same problem links tell no subscriber anything", async () => {
    const { saveRequestEdits } = await import("@/app/(app)/requests/[id]/edit-actions");
    const { requestEditSnapshot } = await import("@/lib/request-edit");
    const { removeReviewer } = await import("@/app/(app)/requests/[id]/reviewer-actions");
    const { linkSameProblem } = await import("@/app/(app)/requests/[id]/same-problem-actions");
    const id = await openRequest();
    const other = await openRequest();
    for (const person of [ADMIN, TEAMMATE, VIEWER]) await choose(person, id, true);
    const before = await everyonesItems(id);

    const values = (change: Record<string, unknown> = {}) => ({
      title: "Checkout problem",
      description: "People cannot complete checkout",
      affectedPeople: "",
      desiredChange: "",
      observedEvidence: "",
      uncertainty: "",
      usefulLink: "",
      labelKeys: [] as string[],
      projectId: null,
      requestType: null,
      priority: "none",
      expectedImpact: null,
      reframedProblem: null,
      extractedSolution: null,
      ...change,
    });
    as(REQUESTER);
    expect(
      await saveRequestEdits(
        id,
        {
          snapshot: requestEditSnapshot(values() as never),
          changes: values({ desiredChange: "People finish checkout" }) as never,
        },
        { orgId: ORG },
      ),
    ).toEqual({ success: true });
    await askToReview(REQUESTER, id, REVIEWER);
    const [{ reviewers }] = await connection<{ reviewers: { id: string }[] }[]>`
      select reviewers from request_agreements where request_id = ${id}`;
    as(REQUESTER);
    expect(await removeReviewer(await changeContext(id), { reviewerId: reviewers[0].id })).toMatchObject({
      success: true,
    });
    as(TEAMMATE);
    expect(await linkSameProblem({ requestId: id, otherRequestId: other }, { orgId: ORG })).toEqual({ success: true });

    expect(await everyonesItems(id)).toEqual(before);
  });

  it("Corrections and Follow-up Requests tell no subscriber anything", async () => {
    const { changeRequestOutcome, createFollowUpRequest } = await import("@/app/(app)/requests/[id]/outcome-actions");
    const id = await doneRequest();
    await recordRelease(REQUESTER, id);
    for (const person of [ADMIN, TEAMMATE, VIEWER]) await choose(person, id, true);
    as(REQUESTER);
    expect(await createFollowUpRequest(await changeContext(id), { reason: "Try the next step" })).toMatchObject({
      success: true,
    });
    await close(REQUESTER, id);
    const before = await everyonesItems(id);
    as(REQUESTER);
    expect(
      await changeRequestOutcome(await changeContext(id), {
        kind: "correction",
        field: "evidence",
        correction: "The export covered 21–27 October",
        reason: "Dashboard date range was mislabelled",
      }),
    ).toMatchObject({ success: true });
    expect(await everyonesItems(id)).toEqual(before);
  });
});
