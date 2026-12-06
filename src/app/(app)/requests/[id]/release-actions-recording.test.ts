import { setMembers } from "@/test/member-fixtures";
import { requireTestDatabase } from "@/test/test-database";
import { randomUUID } from "node:crypto";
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
it("records past exposure once and derives UTC measurement deadline from exposure rather than recording time", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-25T12:00:00Z"));
  const api = await import("./release-actions");
  const id = await fixture();
  const ctx = context(id);
  const saved = await api.changeRequestRelease(ctx, release);
  expect(saved).toEqual({ success: true, revision: 1 });
  expect(await api.changeRequestRelease(ctx, release)).toEqual(saved);
  const view = await api.readRequestRelease(id, { orgId });
  // #278: the release saves the agreed goal's audience in the plan's own words, not the Request's "Users" field.
  expect(view).toMatchObject({
    release: { exposureDate: "2026-10-21", audience: "All users", dueDate: "2026-10-28", windowKind: "relative" },
    measurement: { label: "Due in 3 days", due: false },
    requesterId: "release_owner",
  });
  const [row] = await connection`select status,priority,release_state from requests where id=${id}`;
  expect(row.status).toBe("done");
  expect(row.priority).toBe("high");
  expect(row.release_state.history).toHaveLength(1);
});
it("uses the exact UTC deadline boundary and never auto-closes", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-27T23:59:59.999Z"));
  const api = await import("./release-actions");
  const id = await fixture();
  await api.changeRequestRelease(context(id), release);
  expect(await api.readRequestRelease(id, { orgId })).toMatchObject({
    measurement: { due: false, label: "Due in 1 day" },
  });
  vi.setSystemTime(new Date("2026-10-28T00:00:00Z"));
  expect(await api.readRequestRelease(id, { orgId })).toMatchObject({ measurement: { due: true, label: "Due today" } });
  vi.setSystemTime(new Date("2026-10-29T00:00:00Z"));
  expect(await api.readRequestRelease(id, { orgId })).toMatchObject({
    measurement: { due: true, label: "Overdue 1 day" },
  });
  const [row] = await connection`select status,exception_closure from requests where id=${id}`;
  expect(row).toMatchObject({ status: "done", exception_closure: null });
});
it("keeps fixed dates unchanged after late release and reasoned correction; void retains every fact", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-30T00:00:00Z"));
  const api = await import("./release-actions");
  const id = await fixture(true);
  expect(await api.changeRequestRelease(context(id), release)).toHaveProperty("success", true);
  expect(
    await api.changeRequestRelease(context(id, 1), {
      ...release,
      kind: "correct",
      exposureDate: "2026-10-22",
      reason: "Release log had the wrong date",
    }),
  ).toHaveProperty("success", true);
  expect(await api.readRequestRelease(id, { orgId })).toMatchObject({
    release: { startDate: "2026-10-01", dueDate: "2026-10-15", windowKind: "fixed" },
  });
  expect(
    await api.changeRequestRelease(context(id, 2), {
      kind: "void",
      reason: "Only staging was exposed",
      neverExposed: true,
    }),
  ).toHaveProperty("success", true);
  const view = await api.readRequestRelease(id, { orgId });
  expect(view).toMatchObject({ release: null, measurement: null });
  if ("error" in view) throw Error(view.error);
  expect(view.history).toHaveLength(3);
  expect(view.history[0].release?.exposureDate).toBe("2026-10-21");
  await expect(connection`update requests set release_state=null where id=${id}`).rejects.toThrow(/immutable/);
});
it("records release with no reviewers and with an open concern", async () => {
  const api = await import("./release-actions");
  const reviewed = await fixture();
  await connection`insert into request_agreements(request_id,org_id,reviewers) values (${reviewed},${orgId},${connection.json([{ id: randomUUID(), nominee: { kind: "member", userId: "release_developer" }, displayNameAtSelection: "Developer", addedBy: "release_owner", note: "", decision: { kind: "concern", actorId: "release_developer", at: "2026-10-20T00:00:00.000Z", reason: "API not ready" } }])})`;
  expect(await api.changeRequestRelease(context(reviewed), release)).toHaveProperty("success", true);
  expect(await api.changeRequestRelease(context(await fixture()), release)).toHaveProperty("success", true);
});
it("serializes concurrent duplicate release and rejects reuse of its operation key for different facts", async () => {
  const api = await import("./release-actions");
  const id = await fixture();
  const ctx = context(id);
  const results = await Promise.all([api.changeRequestRelease(ctx, release), api.changeRequestRelease(ctx, release)]);
  expect(results).toEqual([
    { success: true, revision: 1 },
    { success: true, revision: 1 },
  ]);
  expect(await api.changeRequestRelease(ctx, { ...release, evidence: "Different evidence" })).toHaveProperty("error");
  expect(await api.changeRequestRelease(context(id, 1), release)).toHaveProperty("error");
});
it("release locks out Done undo", async () => {
  const api = await import("./release-actions");
  const id = await fixture();
  await api.changeRequestRelease(context(id), release);
  expect(await (await import("./actions")).undoMarkDone(id, { orgId })).toHaveProperty("error");
});
it("preserves fixed-date additions on legacy metric and verification commitments", async () => {
  const api = await import("./release-actions");
  for (const kind of ["metric", "verification"]) {
    const id = await fixture();
    const impact =
      kind === "metric"
        ? { kind, metric: "Checkout", baseline: 50, target: 80, unit: "%", source: "Analytics", reviewAfterDays: 7 }
        : { kind, result: "Keyboard checkout works", source: "Checklist", reviewAfterDays: 14 };
    const measurement = {
      audience: "all",
      platform: "web",
      exactDates: true,
      startDate: "2026-10-01",
      endDate: "2026-10-15",
    };
    await connection`update requests set expected_impact=${connection.json({ ...impact, measurement })} where id=${id}`;
    expect(await api.changeRequestRelease(context(id), release)).toHaveProperty("success", true);
    expect(await api.readRequestRelease(id, { orgId })).toMatchObject({
      release: { windowKind: "fixed", dueDate: "2026-10-15" },
    });
  }
});
it("does not restart the Done undo clock and refuses edits to any earlier audit event", async () => {
  const api = await import("./release-actions");
  const id = await fixture();
  const [before] = await connection`select updated_at from requests where id=${id}`;
  await api.changeRequestRelease(context(id), release);
  const [after] = await connection`select updated_at from requests where id=${id}`;
  expect(after.updated_at).toEqual(before.updated_at);
  await expect(
    connection`update requests set release_state=jsonb_set(release_state,'{history,0,input,evidence}','"rewritten"') where id=${id}`,
  ).rejects.toThrow(/immutable/);
  await expect(connection`delete from requests where id=${id}`).rejects.toThrow(/immutable/);
});
