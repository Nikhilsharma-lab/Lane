/**
 * #197: the Metrics library's actions on Settings → Metrics, against the real test database, with the
 * session's role switched between Admin, Member and Guest. Results are read back through the library.
 */
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { requireTestDatabase } from "@/test/test-database";
import { actions, ADMIN, GUEST, library, MEMBER, PREFIX, ROLES, trialStarts } from "./metrics-actions-fixtures";

const session = vi.hoisted(() => ({ userId: "" as string | null, orgId: "", role: "member" }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/session", () => ({ readSession: async () => (session.userId ? { ...session } : null) }));

let connection: ReturnType<typeof postgres>;
let workspaces = 0;
let orgId = "";

const actAs = (role: keyof typeof ROLES) =>
  Object.assign(session, { userId: ROLES[role][0], role: ROLES[role][1], orgId });
const context = () => ({ orgId });
const all = async () => (await library()).listMetricDefinitions({ orgId }, { includeArchived: true });
const active = async () => (await library()).listMetricDefinitions({ orgId });
const historyOf = async (id: string) => (await library()).readMetricDefinitionHistory({ orgId }, id);
const named = async (name: string) => (await all()).find((definition) => definition.name === name)!;

/** Adds a metric of the workspace's own, as an Admin (only Admins create them, 2026-12-12), then acts as before. */
async function add(input: Record<string, unknown> = trialStarts) {
  const before = { userId: session.userId, role: session.role };
  Object.assign(session, { userId: ADMIN, role: "admin" });
  try {
    const result = await (await actions()).addMetricDefinition(input as never, context());
    if (!("ok" in result)) throw new Error(`add refused: ${result.error}`);
    return result.id;
  } finally {
    Object.assign(session, before);
  }
}

beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL!);
  requireTestDatabase(process.env.DATABASE_URL);
  connection = postgres(url.toString(), { max: 1, prepare: false });
  for (const id of [ADMIN, MEMBER, GUEST])
    await connection`insert into profiles (id,full_name,email) values (${id},${id},${id + "@example.test"})`;
});
beforeEach(async () => {
  orgId = `${PREFIX}${++workspaces}`;
  await connection`insert into organizations (id,name,slug) values (${orgId},'Metrics actions',${orgId.replaceAll("_", "-")})`;
  actAs("member");
});
afterAll(async () => {
  if (!connection) return;
  await connection`delete from organizations where id like ${PREFIX + "%"}`;
  await connection`delete from profiles where id in (${ADMIN},${MEMBER},${GUEST})`;
  await connection.end();
});

describe("Archiving and restoring a Metric definition", () => {
  it("lets an Admin archive one: it leaves the active library, stays in the full one, and history keeps the change", async () => {
    const id = await add();
    actAs("admin");
    expect(await (await actions()).archiveMetricDefinition({ id }, context())).toEqual({ ok: true });
    expect((await active()).map((definition) => definition.id)).not.toContain(id);
    const archived = await named("Trial starts");
    expect(archived.archivedAt).toBeInstanceOf(Date);
    const [, entry] = await historyOf(id);
    expect(entry).toMatchObject({
      revision: 2,
      kind: "archived",
      authorId: ADMIN,
      before: { name: "Trial starts", archivedAt: null },
      after: { name: "Trial starts", archivedAt: archived.archivedAt!.toISOString() },
    });
  });

  it("lets an Admin restore an archived one, recorded in history", async () => {
    const id = await add();
    actAs("admin");
    const { archiveMetricDefinition, restoreMetricDefinition } = await actions();
    await archiveMetricDefinition({ id }, context());
    expect(await restoreMetricDefinition({ id }, context())).toEqual({ ok: true });
    expect((await active()).find((definition) => definition.id === id)).toMatchObject({ archivedAt: null });
    expect((await historyOf(id)).map((entry) => [entry.kind, entry.authorId])).toEqual([
      ["created", ADMIN],
      ["archived", ADMIN],
      ["restored", ADMIN],
    ]);
    expect((await historyOf(id))[2]).toMatchObject({
      before: { archivedAt: expect.any(String) },
      after: { archivedAt: null },
    });
  });

  it.each(["member", "guest"] as const)(
    "refuses archive and restore from a %s, even when asked directly",
    async (role) => {
      const id = await add();
      const other = await add({ name: "Signups", unit: "count" });
      actAs("admin");
      const { archiveMetricDefinition, restoreMetricDefinition } = await actions();
      await archiveMetricDefinition({ id: other }, context());
      actAs(role);
      const message =
        role === "member"
          ? "Only Admins can archive or restore metrics."
          : "You can’t change the Metrics library in this workspace.";
      expect(await archiveMetricDefinition({ id }, context())).toEqual({ error: message });
      expect(await restoreMetricDefinition({ id: other }, context())).toEqual({ error: message });
      expect((await named("Trial starts")).archivedAt).toBeNull();
      expect((await named("Signups")).archivedAt).toBeInstanceOf(Date);
      expect(await historyOf(id)).toHaveLength(1);
      expect(await historyOf(other)).toHaveLength(2);
    },
  );

  it("lets a new definition reuse an archived one's name", async () => {
    const archived = await add();
    actAs("admin");
    await (await actions()).archiveMetricDefinition({ id: archived }, context());
    actAs("member");
    const reused = await add({ ...trialStarts, name: "trial starts" });
    expect(reused).not.toBe(archived);
    expect(
      (await active())
        .filter((definition) => definition.name.toLowerCase() === "trial starts")
        .map((definition) => definition.id),
    ).toEqual([reused]);
  });

  it("won't restore one whose name an active definition now has, and says what to do", async () => {
    const archived = await add();
    actAs("admin");
    const { archiveMetricDefinition, restoreMetricDefinition } = await actions();
    await archiveMetricDefinition({ id: archived }, context());
    await add({ ...trialStarts, name: "Trial Starts" });
    expect(await restoreMetricDefinition({ id: archived }, context())).toEqual({
      error: "An active metric is already called “Trial Starts”. Rename this one or that one first.",
    });
    expect((await all()).find((definition) => definition.id === archived)?.archivedAt).toBeInstanceOf(Date);
  });

  it("keeps an archived definition editable, and records nothing for archiving or restoring twice", async () => {
    const id = await add();
    actAs("admin");
    const { archiveMetricDefinition, editMetricDefinition, restoreMetricDefinition } = await actions();
    await archiveMetricDefinition({ id }, context());
    expect(await archiveMetricDefinition({ id }, context())).toEqual({ ok: true });
    actAs("member");
    expect(await editMetricDefinition({ ...trialStarts, id, name: "Trials started" }, context())).toEqual({ ok: true });
    actAs("admin");
    await restoreMetricDefinition({ id }, context());
    expect(await restoreMetricDefinition({ id }, context())).toEqual({ ok: true });
    expect((await historyOf(id)).map((entry) => entry.kind)).toEqual(["created", "archived", "edited", "restored"]);
  });

  it("leaves a merged-away definition alone", async () => {
    const id = await add();
    const kept = await add({ name: "Signups", unit: "count" });
    // Merging arrives with #202; set it up directly here.
    await connection`update metric_definitions set merged_into_id = ${kept} where id = ${id}`;
    actAs("admin");
    const { archiveMetricDefinition, editMetricDefinition, restoreMetricDefinition } = await actions();
    const merged = { error: "This metric was merged into another one, so it can’t be changed." };
    expect(await editMetricDefinition({ ...trialStarts, id, name: "Renamed" }, context())).toEqual(merged);
    expect(await archiveMetricDefinition({ id }, context())).toEqual(merged);
    expect(await restoreMetricDefinition({ id }, context())).toEqual(merged);
    expect(await historyOf(id)).toHaveLength(1);
  });

  it("refuses a definition from another workspace", async () => {
    const id = await add();
    const mine = orgId;
    orgId = `${PREFIX}${++workspaces}`;
    await connection`insert into organizations (id,name,slug) values (${orgId},'Other metrics',${orgId.replaceAll("_", "-")})`;
    actAs("admin");
    expect(await (await actions()).archiveMetricDefinition({ id }, context())).toEqual({
      error: "That metric isn’t in this workspace.",
    });
    orgId = mine;
    expect((await named("Trial starts")).archivedAt).toBeNull();
  });
});
