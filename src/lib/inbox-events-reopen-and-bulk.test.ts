/**
 * #622 (spec #620, decided in #612): Reopen takes back unread Done items, and a bulk action gives one item per Request.
 * Driven through the actions people use against the real test database; what's asserted is what each person's Inbox
 * holds. Shared setup is in inbox-events-fixtures.ts.
 */
import { describe, expect, it, vi } from "vitest";
import type { Session } from "@/lib/session";
import {
  ORG,
  REQUESTER,
  PICKER,
  TEAMMATE,
  VIEWER,
  as,
  file,
  choose,
  pickUp,
  markDone,
  reopen,
  inboxOf,
  fyi,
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

describe("Reopen", () => {
  it("takes back the unread Done items and keeps a read one", async () => {
    const { markNotificationRead } = await import("@/app/(app)/notifications/actions");
    const id = await file(REQUESTER);
    await choose(TEAMMATE, id, true);
    await pickUp(PICKER, id);
    await markDone(PICKER, id);
    const [read] = (await inboxOf(TEAMMATE)).forYourInformation.filter(
      (i) => i.requestId === id && i.type === "request_done",
    );
    as(TEAMMATE);
    expect(await markNotificationRead(read.id, { orgId: ORG })).toEqual({ success: true });
    expect(await reopen(PICKER, id)).toMatchObject({ success: true });
    expect(await fyi(REQUESTER, id)).toEqual([`request_picked_up by ${PICKER}`]);
    const kept = (await inboxOf(TEAMMATE, read.id)).forYourInformation.filter((i) => i.requestId === id);
    expect(kept.map((i) => `${i.type} read:${i.readAt !== null}`).sort()).toEqual([
      "request_done read:true",
      "request_picked_up read:false",
    ]);
  });
});

describe("bulk actions", () => {
  it("a bulk pickup of three Requests gives each subscriber three items", async () => {
    const { pickUpRequests } = await import("@/app/(app)/requests/[id]/actions");
    const ids = [await file(REQUESTER), await file(REQUESTER), await file(REQUESTER)];
    for (const id of ids) await choose(VIEWER, id, true);
    as(PICKER);
    expect(await pickUpRequests(ids, { orgId: ORG })).toMatchObject({ moved: expect.arrayContaining(ids) });
    for (const person of [REQUESTER, VIEWER]) {
      const items = (await inboxOf(person)).forYourInformation.filter(
        (i) => ids.includes(i.requestId!) && i.type === "request_picked_up",
      );
      expect(items.map((i) => i.requestId).sort()).toEqual([...ids].sort());
    }
  });
});
