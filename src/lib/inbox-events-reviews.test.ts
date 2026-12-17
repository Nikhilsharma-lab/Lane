/**
 * #622 (spec #620, decided in #612): review answers. Looks good reaches the Requester and whoever asked for the review;
 * a Concern is Needs you for the Requester and For your information for whoever asked, if someone else. Driven
 * through the actions people use against the real test database; what's asserted is what each person's Inbox holds.
 * Shared setup is in inbox-events-fixtures.ts.
 */
import { describe, expect, it, vi } from "vitest";
import type { Session } from "@/lib/session";
import {
  ORG,
  REQUESTER,
  TEAMMATE,
  REVIEWER,
  VIEWER,
  connection,
  openRequest,
  choose,
  askToReview,
  answer,
  inboxOf,
  fyi,
  needsYou,
  whoGets,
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

describe("review answers", () => {
  it("Looks good reaches the Requester and whoever asked for the review", async () => {
    const id = await openRequest();
    await askToReview(TEAMMATE, id, REVIEWER);
    await choose(VIEWER, id, true);
    expect(await answer(REVIEWER, id, "looks_good")).toMatchObject({ success: true });
    expect(await whoGets(id, "review_looks_good")).toEqual([REQUESTER, TEAMMATE].sort());
  });

  it("Looks good on a review the Requester asked for is one item for them", async () => {
    const id = await openRequest();
    await askToReview(REQUESTER, id, REVIEWER);
    await answer(REVIEWER, id, "looks_good");
    expect(await fyi(REQUESTER, id)).toEqual([`review_looks_good by ${REVIEWER}`]);
  });

  it("a Concern needs the Requester, and is For your information to whoever else asked", async () => {
    const id = await openRequest();
    await askToReview(TEAMMATE, id, REVIEWER);
    expect(await answer(REVIEWER, id, "concern", "The empty state is missing")).toMatchObject({ success: true });
    expect(await needsYou(REQUESTER, id)).toEqual(["concern"]);
    expect(await whoGets(id, "review_concern")).toEqual([TEAMMATE]);
    const [item] = (await inboxOf(TEAMMATE)).forYourInformation.filter((i) => i.requestId === id);
    expect(item).toMatchObject({ type: "review_concern", detail: "The empty state is missing" });
  });

  it("a Requester who asked for their own review gets the Concern only as Needs you", async () => {
    const id = await openRequest();
    await askToReview(REQUESTER, id, REVIEWER);
    await answer(REVIEWER, id, "concern", "The empty state is missing");
    expect(await needsYou(REQUESTER, id)).toEqual(["concern"]);
    expect(await fyi(REQUESTER, id)).toEqual([]);
  });

  it("a Concern stored for the Requester before #622 stays out of their For your information", async () => {
    const id = await openRequest();
    await connection`
      insert into notifications(user_id, org_id, type, request_id, actor_id, detail)
      values (${REQUESTER}, ${ORG}, 'review_concern', ${id}, ${REVIEWER}, 'Old concern')`;
    expect(await fyi(REQUESTER, id)).toEqual([]);
  });
});
