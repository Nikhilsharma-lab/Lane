/**
 * #622 (spec #620, decided in #612): who gets an Inbox item for each step of a Request's journey, for all four roles.
 * Driven through the actions people use against the real test database; what's asserted is what each person's Inbox
 * holds (the read model's loader). Shared setup is in inbox-events-fixtures.ts.
 *
 * | Event | Who gets an item |
 * |---|---|
 * | Release recorded, Closed, Closed without a result | subscribers |
 * | Handover | the new Requester only |
 * | Guest submission taken on | the Guest submitter |
 * | Guest submission waiting to be taken on | every Admin |
 */
import { describe, expect, it, vi } from "vitest";
import type { Session } from "@/lib/session";
import {
  ORG,
  connection,
  ADMIN,
  OTHER_ADMIN,
  REQUESTER,
  PICKER,
  TEAMMATE,
  VIEWER,
  GUEST,
  changeRole,
  file,
  doneRequest,
  choose,
  pickUp,
  recordRelease,
  close,
  closeWithoutResult,
  handOver,
  takeOn,
  inboxOf,
  fyi,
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

describe("Release recorded", () => {
  it("reaches the Request's subscribers in every role that can see it, never whoever recorded it", async () => {
    const id = await doneRequest();
    for (const person of [ADMIN, TEAMMATE, VIEWER]) await choose(person, id, true);
    expect(await choose(GUEST, id, true)).toEqual({ error: "Request not found." });
    expect(await recordRelease(PICKER, id)).toMatchObject({ success: true });
    expect(await whoGets(id, "release_recorded")).toEqual([ADMIN, REQUESTER, TEAMMATE, VIEWER].sort());
    expect(await fyi(VIEWER, id)).toEqual([`release_recorded by ${PICKER}`]);
  });
});

describe("Closed", () => {
  it("reaches the subscribers when the Requester closes it with its result", async () => {
    const id = await doneRequest();
    await recordRelease(REQUESTER, id);
    for (const person of [ADMIN, TEAMMATE, VIEWER]) await choose(person, id, true);
    expect(await close(REQUESTER, id)).toMatchObject({ success: true });
    expect(await whoGets(id, "request_closed")).toEqual([ADMIN, TEAMMATE, VIEWER].sort());
    const [item] = (await inboxOf(VIEWER)).forYourInformation.filter((i) => i.requestId === id);
    expect(item).toMatchObject({ type: "request_closed", detail: "measured" });
  });

  it("says when it closed without a result, and reaches the Guest whose submission it was", async () => {
    // A Guest submission the picker took on and is working on (filing subscribes the Guest).
    const [{ id }] = await connection<{ id: string }[]>`
      insert into requests(org_id,title,description,created_by,guest_submission,taken_on_by,taken_on_at,status,assigned_to)
      values (${ORG},'Invoices','Guest asks for invoices',${GUEST},true,${PICKER},now(),'in_progress',${PICKER})
      returning id`;
    for (const person of [TEAMMATE, VIEWER]) await choose(person, id, true);
    expect(await closeWithoutResult(PICKER, id)).toMatchObject({ success: true });
    expect(await whoGets(id, "request_closed")).toEqual([GUEST, TEAMMATE, VIEWER].sort());
    const [item] = (await inboxOf(GUEST)).forYourInformation.filter((i) => i.type === "request_closed");
    expect(item).toMatchObject({ requestId: id, detail: "without_result" });
  });
});

describe("handover", () => {
  it("tells only the new Requester that the Request was handed to them", async () => {
    const id = await file(REQUESTER);
    await pickUp(PICKER, id);
    await choose(VIEWER, id, true);
    await changeRole(REQUESTER, "viewer");
    expect(await handOver(ADMIN, id, TEAMMATE)).toMatchObject({ success: true });
    expect(await whoGets(id, "handed_over")).toEqual([TEAMMATE]);
    expect(await fyi(TEAMMATE, id)).toEqual([`handed_over by ${ADMIN}`]);
  });
});

describe("Guest submissions", () => {
  it("tell every Admin that a Guest submission is waiting, and nobody else", async () => {
    const id = await file(GUEST);
    expect(await whoGets(id, "guest_submitted")).toEqual([ADMIN, OTHER_ADMIN].sort());
    expect(await fyi(ADMIN, id)).toEqual([`guest_submitted by ${GUEST}`]);
  });

  it("tell the Guest who took their submission on, and nobody else", async () => {
    const id = await file(GUEST);
    expect(await takeOn(PICKER, id)).toMatchObject({ success: true });
    expect(await whoGets(id, "taken_on")).toEqual([GUEST]);
    expect(await fyi(GUEST, id)).toEqual([`taken_on by ${PICKER}`]);
  });

  it("a Member's Request doesn't tell the Admins anything", async () => {
    const id = await file(REQUESTER);
    expect(await whoGets(id, "guest_submitted")).toEqual([]);
  });
});
