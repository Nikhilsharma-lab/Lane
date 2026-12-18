import { addMembers, removeMember, setMembers } from "@/test/member-fixtures";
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
it("hands over only from a departed Requester to an active member, retains authorship and permits repeat transfers and lost-response retry", async () => {
  const api = await import("./release-actions");
  const id = await fixture();
  session.userId = "release_admin";
  session.role = "admin";
  const transfer = { kind: "transfer", recipientId: "release_next", reason: "Original owner left the workspace" };
  expect(await api.changeRequestRelease(context(id), transfer)).toHaveProperty("error");
  await removeMember(orgId, "release_owner");
  expect(await api.changeRequestRelease(context(id), { ...transfer, recipientId: "unknown" })).toEqual({
    error: "Choose an active Admin or Member of this workspace.",
  });
  const ctx = context(id);
  const result = await api.changeRequestRelease(ctx, transfer);
  expect(result).toEqual({ success: true, revision: 1 });
  expect(await api.changeRequestRelease(ctx, transfer)).toEqual(result);
  session.userId = "release_next";
  session.role = "member";
  expect(await api.changeRequestRelease(context(id, 1), release)).toHaveProperty("success", true);
  const [row] = await connection`select created_by,release_state from requests where id=${id}`;
  expect(row.created_by).toBe("release_owner");
  expect(row.release_state.ownerId).toBe("release_next");
  expect(row.release_state.history[0]).toMatchObject({
    actorId: "release_admin",
    previousOwnerId: "release_owner",
    ownerId: "release_next",
  });
  session.userId = "release_owner";
  expect(
    await api.changeRequestRelease(context(id, 2), { kind: "void", reason: "Stale owner", neverExposed: true }),
  ).toHaveProperty("error");
  await removeMember(orgId, "release_next");
  session.userId = "release_admin";
  session.role = "admin";
  expect(await api.changeRequestRelease(context(id, 2), { ...transfer, recipientId: "release_admin" })).toHaveProperty(
    "success",
    true,
  );
});
it("names a departed owner and every history actor from saved profiles, for Viewers too", async () => {
  const api = await import("./release-actions");
  const id = await fixture();
  await connection`update profiles set full_name='Maya Chen' where id='release_owner'`;
  await connection`update profiles set full_name='Ana Admin' where id='release_admin'`;
  try {
    await api.changeRequestRelease(context(id), release);
    await removeMember(orgId, "release_owner");
    session.userId = "release_admin";
    session.role = "admin";
    const departed = await api.readRequestRelease(id, { orgId });
    expect(departed).toMatchObject({ requesterName: "Maya Chen", names: { release_owner: "Maya Chen" } });
    await api.changeRequestRelease(context(id, 1), {
      kind: "transfer",
      recipientId: "release_next",
      reason: "Owner left",
    });
    session.userId = "release_owner";
    session.role = "viewer";
    const viewer = await api.readRequestRelease(id, { orgId });
    expect(viewer).toMatchObject({
      requesterName: "release_next",
      names: { release_owner: "Maya Chen", release_admin: "Ana Admin", release_next: "release_next" },
    });
  } finally {
    await connection`update profiles set full_name=id where id in ('release_owner','release_admin')`;
  }
});
it("a departed owner cannot win a transfer/release race or replay an old release after transfer", async () => {
  const api = await import("./release-actions");
  const id = await fixture();
  const first = context(id);
  await api.changeRequestRelease(first, release);
  await removeMember(orgId, "release_owner");
  // readSession() captures the session synchronously, so each call below runs as the user set before it.
  const staleRelease = api.changeRequestRelease(first, release);
  const staleCorrection = api.changeRequestRelease(context(id, 1), {
    ...release,
    kind: "correct",
    exposureDate: "2026-10-01",
    reason: "Stale tab",
  });
  session.userId = "release_admin";
  session.role = "admin";
  const transfer = api.changeRequestRelease(context(id, 1), {
    kind: "transfer",
    recipientId: "release_next",
    reason: "Original owner departed",
  });
  const results = await Promise.all([staleRelease, staleCorrection, transfer]);
  expect(results[0]).toHaveProperty("error");
  expect(results[1]).toHaveProperty("error");
  expect(results[2]).toEqual({ success: true, revision: 2 });
  // With access restored, the former Requester corrects like any member, against the current revision only.
  await addMembers(orgId, { release_owner: "member" });
  session.userId = "release_owner";
  session.role = "member";
  expect(
    await api.changeRequestRelease(context(id, 1), {
      ...release,
      kind: "correct",
      exposureDate: "2026-10-01",
      reason: "Stale tab",
    }),
  ).toEqual({ error: "Request changed. Reload before trying again." });
  const view = await api.readRequestRelease(id, { orgId });
  expect(view).toMatchObject({
    requesterId: "release_next",
    actions: { close: { allowed: false, reason: "Only the Requester, release_next, can close this." } },
    release: { exposureDate: "2026-10-21", dueDate: "2026-10-28" },
  });
});
it("an admin hands over an In progress Request before any release, creating the release record with no release", async () => {
  const api = await import("./release-actions");
  const id = await fixture();
  await connection`update requests set status='in_progress' where id=${id}`;
  const [open] =
    await connection`insert into requests(org_id,title,description,created_by,status) values (${orgId},'Not started','No pickup','release_owner','open') returning id`;
  await removeMember(orgId, "release_owner");
  session.userId = "release_admin";
  session.role = "admin";
  const handover = { kind: "transfer", recipientId: "release_next", reason: "Requester left the workspace" };
  expect(await api.changeRequestRelease(context(open.id), handover)).toEqual({
    error: "Handover opens once the work is picked up.",
  });
  expect(await api.readRequestRelease(id, { orgId })).toMatchObject({
    journey: { status: "in_progress" },
    actions: { handover: { allowed: true }, release: { allowed: false, reason: "Opens once the work is Done." } },
  });
  expect(await api.changeRequestRelease(context(id), handover)).toEqual({ success: true, revision: 1 });
  const [row] = await connection`select status,release_state from requests where id=${id}`;
  expect(row.status).toBe("in_progress");
  expect(row.release_state).toMatchObject({
    ownerId: "release_next",
    release: null,
    history: [
      {
        actorId: "release_admin",
        previousOwnerId: "release_owner",
        ownerId: "release_next",
        release: null,
        previousRelease: null,
      },
    ],
  });
  expect(await api.readRequestRelease(id, { orgId })).toMatchObject({
    requesterId: "release_next",
    actions: { handover: { allowed: false, reason: "release_next still has workspace access." } },
  });
  session.userId = "release_pm";
  session.role = "member";
  await removeMember(orgId, "release_next");
  expect(await api.changeRequestRelease(context(id, 1), { ...handover, recipientId: "release_pm" })).toEqual({
    error: "Only a workspace admin can hand this over.",
  });
});
