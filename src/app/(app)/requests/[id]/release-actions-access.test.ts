import { callAction } from "@/lib/action-call";
import { removeMember, setMembers } from "@/test/member-fixtures";
import { requireTestDatabase } from "@/test/test-database";
import postgres from "postgres";
import { afterAll, beforeAll, afterEach, expect, it, vi } from "vitest";
import type { Session } from "@/lib/session";
import { context, orgId, release, roles } from "./release-actions-fixtures";
const session = vi.hoisted((): Session => ({ userId: "release_owner", orgId: "org_release", role: "member" }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
// A blank userId is a signed-out visitor.
vi.mock("@/lib/session", () => ({ readSession: async () => (session.userId ? { ...session } : null) }));
const connection = postgres(requireTestDatabase(process.env.DATABASE_URL).url, { max: 6, prepare: false });
beforeAll(async () => {
  await connection`insert into organizations(id,name,slug) values (${orgId},'Release tests','release-tests') on conflict do nothing`;
  for (const id of Object.keys(roles))
    await connection`insert into profiles(id,full_name,email) values (${id},${id},${id + "@example.test"}) on conflict do nothing`;
  await setMembers(orgId, roles);
});
afterAll(() => connection.end());
afterEach(async () => {
  vi.useRealTimers();
  session.userId = "release_owner";
  session.orgId = orgId;
  session.role = "member";
  await setMembers(orgId, roles);
});
async function fixture(fixed = false) {
  const [row] =
    await connection`insert into requests(org_id,title,description,affected_people,created_by,status,priority,created_at) values (${orgId},'Checkout problem','Unable to pay','All shoppers','release_owner','done','high','2026-10-01T00:00:00Z') returning *`;
  const impact = {
    kind: "measurement",
    version: 2,
    primary: { key: "conversion", name: "", unit: "percent", current: 50, target: 80, noBaseline: false, check: "" },
    measurement: {
      audience: "all",
      platform: "all",
      windowDays: 7,
      exactDates: fixed,
      startDate: fixed ? "2026-10-01" : "",
      endDate: fixed ? "2026-10-15" : "",
    },
    guardrails: [],
  };
  await connection`update requests set expected_impact=${connection.json(impact)} where id=${row.id}`;
  return row.id as string;
}
it("blocks wrong lifecycle, guests and foreign workspace reads/writes", async () => {
  const api = await import("./release-actions");
  const id = await fixture();
  session.role = "guest";
  expect(await api.readRequestRelease(id, { orgId })).toHaveProperty("release", null);
  expect(await api.changeRequestRelease(context(id), release)).toHaveProperty("error");
  session.userId = "release_next";
  expect(await api.readRequestRelease(id, { orgId })).toHaveProperty("error");
  session.role = "member";
  session.orgId = "org_foreign";
  expect(await api.readRequestRelease(id, { orgId: session.orgId })).toHaveProperty("error");
  expect(await api.changeRequestRelease({ ...context(id), orgId: session.orgId }, release)).toHaveProperty("error");
  session.orgId = orgId;
  session.userId = "release_owner";
  await connection`update requests set status='in_progress' where id=${id}`;
  expect(await api.changeRequestRelease(context(id), release)).toEqual({ error: "Opens once the work is Done." });
});
it("lets the Requester correct and void a release after another member departs", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-25T00:00:00Z"));
  const api = await import("./release-actions");
  const id = await fixture();
  await api.changeRequestRelease(context(id), release);
  await removeMember(orgId, "release_designer");
  expect(await api.readRequestRelease(id, { orgId })).toMatchObject({ actions: { correctRelease: { allowed: true } } });
  expect(
    await api.changeRequestRelease(context(id, 1), {
      ...release,
      kind: "correct",
      exposureDate: "2026-10-20",
      reason: "Verified original exposure log",
    }),
  ).toHaveProperty("success", true);
  expect(await api.readRequestRelease(id, { orgId })).toMatchObject({
    release: { exposureDate: "2026-10-20", dueDate: "2026-10-27", audience: "All users" },
  });
  expect(
    await api.changeRequestRelease(context(id, 2), {
      kind: "void",
      reason: "Only staging was exposed",
      neverExposed: true,
    }),
  ).toHaveProperty("success", true);
});
it("any active member records, corrects and voids a release, each attributed to them; a guest cannot", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-25T00:00:00Z"));
  const api = await import("./release-actions");
  const id = await fixture();
  session.userId = "release_developer";
  expect(await api.readRequestRelease(id, { orgId })).toMatchObject({
    requesterId: "release_owner",
    requesterName: "release_owner",
    journey: { status: "done" },
    workStatus: "done",
    pickedUpAt: null,
    doneAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
    actions: {
      release: { allowed: true },
      close: { allowed: false, reason: "Only the Requester, release_owner, can close this." },
    },
  });
  expect(await api.changeRequestRelease(context(id), release)).toHaveProperty("success", true);
  session.userId = "release_pm";
  expect(await api.readRequestRelease(id, { orgId })).toMatchObject({
    journey: { status: "measuring", label: "Measuring" },
    actions: {
      correctRelease: { allowed: true },
      voidRelease: { allowed: true },
      release: { allowed: false, reason: "The release is already recorded." },
    },
  });
  expect(
    await api.changeRequestRelease(context(id, 1), {
      ...release,
      kind: "correct",
      exposureDate: "2026-10-20",
      reason: "Verified original exposure log",
    }),
  ).toHaveProperty("success", true);
  session.userId = "release_admin";
  session.role = "admin";
  expect(
    await api.changeRequestRelease(context(id, 2), {
      kind: "void",
      reason: "Only staging was exposed",
      neverExposed: true,
    }),
  ).toHaveProperty("success", true);
  session.userId = "release_designer";
  session.role = "guest";
  expect(await api.readRequestRelease(id, { orgId })).toHaveProperty("error");
  session.userId = "release_owner";
  expect(await api.readRequestRelease(id, { orgId })).toMatchObject({
    actions: { release: { allowed: false, reason: "Guests can follow this Request but can’t change it." } },
  });
  expect(await api.changeRequestRelease(context(id, 3), release)).toHaveProperty("error");
  const [row] = await connection`select release_state from requests where id=${id}`;
  expect(row.release_state.ownerId).toBe("release_owner");
  expect(row.release_state.history.map((e: { actorId: string }) => e.actorId)).toEqual([
    "release_developer",
    "release_pm",
    "release_admin",
  ]);
});
it("nobody records, corrects or voids a release once the Request is closed", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-25T00:00:00Z"));
  const api = await import("./release-actions");
  const outcome = await import("./outcome-actions");
  const closedReleased = await fixture();
  await api.changeRequestRelease(context(closedReleased), release);
  expect(
    await outcome.changeRequestOutcome(context(closedReleased, 1), {
      kind: "exception",
      reasonCode: "rolled_back",
      reason: "",
    }),
  ).toHaveProperty("success", true);
  const closedEarly = await fixture();
  expect(
    await outcome.changeRequestOutcome(context(closedEarly), {
      kind: "exception",
      reasonCode: "cannot_measure",
      reason: "No analytics",
    }),
  ).toHaveProperty("success", true);
  for (const userId of ["release_owner", "release_pm"]) {
    session.userId = userId;
    expect(
      await api.changeRequestRelease(context(closedReleased, 2), { ...release, kind: "correct", reason: "Late fix" }),
    ).toEqual({ error: "This Request is closed." });
    expect(
      await api.changeRequestRelease(context(closedReleased, 2), {
        kind: "void",
        reason: "Late void",
        neverExposed: true,
      }),
    ).toEqual({ error: "This Request is closed." });
    expect(await api.changeRequestRelease(context(closedEarly, 1), release)).toEqual({
      error: "This Request is closed.",
    });
    expect(await api.readRequestRelease(closedEarly, { orgId })).toMatchObject({
      journey: { label: "Closed without a result" },
      actions: { release: { allowed: false, reason: "This Request is closed." } },
    });
  }
});

it("records nothing while the session is ended, and the same operation once the person signs in again", async () => {
  const api = await import("./release-actions");
  const id = await fixture();
  const ctx = context(id);
  const run = vi.fn(() => api.changeRequestRelease(ctx, release));
  session.userId = "";
  expect(await callAction(run)).toEqual({
    error: "Your session ended. Sign in again to continue.",
    sessionExpired: true,
  });
  expect(run).toHaveBeenCalledTimes(1);
  const [before] = await connection`select release_state from requests where id=${id}`;
  expect(before.release_state?.history ?? []).toEqual([]);
  session.userId = "release_pm";
  const result = await callAction(run);
  expect(result).toEqual({ success: true, revision: 1 });
  const [row] = await connection`select release_state, agreement_revision from requests where id=${id}`;
  expect(row.agreement_revision).toBe(1);
  expect(row.release_state.history).toHaveLength(1);
  expect(row.release_state.history[0]).toMatchObject({ operationId: ctx.operationId, actorId: "release_pm" });
  // An explicit manual retry of the same operation remains idempotent defense.
  expect(await api.changeRequestRelease(ctx, release)).toEqual(result);
});
