/**
 * #197: the Metrics library's actions on Settings → Metrics, against the real test database, with the
 * session's role switched between Admin, Member and Guest. Results are read back through the library.
 */
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { seedStarterMetrics } from "@/test/starter-metrics";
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

describe("Adding a Metric definition", () => {
  it("lets an Admin create one of the workspace's own, recorded in its history with them as author", async () => {
    actAs("admin");
    const result = await (await actions()).addMetricDefinition(trialStarts, context());
    if (!("ok" in result)) throw new Error(result.error);
    const { id } = result;
    expect(await named("Trial starts")).toMatchObject({
      id,
      unit: "count",
      link: trialStarts.link,
      howCounted: trialStarts.howCounted,
      createdBy: ADMIN,
      archivedAt: null,
    });
    const history = await historyOf(id);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      revision: 1,
      kind: "created",
      before: null,
      authorId: ADMIN,
      after: { name: "Trial starts", unit: "count", link: trialStarts.link, howCounted: trialStarts.howCounted },
    });
    expect(history[0].createdAt).toBeInstanceOf(Date);
  });

  // 2026-12-12: only Admins create the workspace's own metrics; Members add Standard metrics.
  it("refuses a Member's own metric and saves nothing", async () => {
    actAs("member");
    expect(await (await actions()).addMetricDefinition(trialStarts, context())).toEqual({
      error: "Only Admins can create metrics. Add a Standard metric, or ask an Admin to create it.",
    });
    expect(await all()).toEqual([]);
  });

  it("refuses a Guest and saves nothing", async () => {
    actAs("guest");
    expect(await (await actions()).addMetricDefinition(trialStarts, context())).toEqual({
      error: "You can’t change the Metrics library in this workspace.",
    });
    expect((await all()).map((definition) => definition.name)).not.toContain("Trial starts");
  });

  it("refuses someone signed out, or acting in another workspace, with the usual messages", async () => {
    const { addMetricDefinition } = await actions();
    session.orgId = `${PREFIX}elsewhere`;
    expect(await addMetricDefinition(trialStarts, context())).toEqual({
      error: "You can’t change the Metrics library in this workspace.",
    });
    session.userId = null;
    expect(await addMetricDefinition(trialStarts, context())).toEqual({
      error: "Your session ended. Sign in again to continue.",
      sessionExpired: true,
    });
    expect((await all()).map((definition) => definition.name)).not.toContain("Trial starts");
  });

  it("refuses a name an active definition already has, ignoring case, and says which", async () => {
    await add();
    actAs("admin");
    const result = await (await actions()).addMetricDefinition({ ...trialStarts, name: "  TRIAL starts " }, context());
    expect(result).toMatchObject({
      error: "A metric called “Trial starts” already exists. Use that one, or choose another name.",
    });
    expect((await all()).filter((definition) => definition.name.toLowerCase() === "trial starts")).toHaveLength(1);
  });

  it("keeps only the name and unit required, and saves blank link and how-it's-counted as nothing", async () => {
    const id = await add({ name: "Signups", unit: "count", link: "  ", howCounted: "" });
    expect(await named("Signups")).toMatchObject({ id, link: null, howCounted: null });
  });

  it("explains each field it can't accept", async () => {
    const result = await (await actions()).addMetricDefinition(
      { name: " ", unit: "furlongs", link: "analytics.example.test", howCounted: "x".repeat(501) },
      context(),
    );
    expect(result).toMatchObject({
      fields: {
        name: "Give the metric a name.",
        unit: "Choose a unit.",
        link: "Enter a link that starts with https:// or http://.",
        howCounted: "Keep how it’s counted to 500 characters or fewer.",
      },
    });
  });
});

describe("Adding a Standard metric (2026-12-12)", () => {
  const add = (data: unknown) =>
    actions().then(({ addStandardMetricDefinition }) => addStandardMetricDefinition(data as never, context()));

  it.each(["member", "admin"] as const)(
    "lets a %s add one: the server builds the definition from the answers, with them as author",
    async (role) => {
      actAs(role);
      const result = await add({ key: "task_completion", answers: ["Checkout"] });
      if (!("ok" in result)) throw new Error(result.error);
      expect(await named("Checkout task completion rate")).toMatchObject({
        id: result.id,
        unit: "percent",
        link: null,
        howCounted:
          "Percentage of people who start checkout and finish it, in the measurement period. Each person counts once.",
        createdBy: ROLES[role][0],
      });
      expect((await historyOf(result.id))[0]).toMatchObject({ kind: "created", authorId: ROLES[role][0] });
    },
  );

  it("keeps a typed name and Time on task's seconds, and nothing else the request says", async () => {
    const result = await add({
      key: "time_on_task",
      answers: ["Checkout"],
      unit: "seconds",
      name: "Checkout speed",
      howCounted: "Anything I like.",
      link: "https://example.test",
    });
    if (!("ok" in result)) throw new Error(result.error);
    expect(await named("Checkout speed")).toMatchObject({
      unit: "seconds",
      link: null,
      howCounted: "Median time from starting checkout to finishing it, in seconds. Unfinished attempts don’t count.",
    });
  });

  it("refuses what isn't a Standard metric's answers, and saves nothing", async () => {
    for (const data of [
      { name: "Trial starts", unit: "count", howCounted: "Trials started per week." },
      { key: "made_up", answers: ["Checkout"] },
      { key: "csat", answers: [] },
      { key: "csat", answers: ["x".repeat(71)] },
      { key: "conversion", answers: ["Visit"] },
      { key: "retention", answers: ["thirty"] },
      { key: "error_rate", answers: ["Checkout"], unit: "percent" },
    ])
      expect(await add(data)).toEqual({ error: "Answer each question to add the metric." });
    expect(await add({ key: "csat", answers: ["Support chat"], name: " " })).toEqual({
      error: "Give the metric a name.",
      fields: { name: "Give the metric a name." },
    });
    expect(await all()).toEqual([]);
  });

  it("refuses a name an active definition already has", async () => {
    await add({ key: "csat", answers: ["Support chat"] });
    expect(await add({ key: "csat", answers: ["support chat"] })).toMatchObject({
      error: "A metric called “Support chat CSAT” already exists. Use that one, or choose another name.",
    });
  });

  it("refuses a Guest (a Viewer: viewer-read-only-actions.test.ts)", async () => {
    actAs("guest");
    expect(await add({ key: "csat", answers: ["Support chat"] })).toEqual({
      error: "You can’t change the Metrics library in this workspace.",
    });
    expect(await all()).toEqual([]);
  });
});

describe("Editing a Metric definition", () => {
  it.each(["member", "admin"] as const)(
    "lets a %s change the name and link, keeping the saved definition, with the before and after in history",
    async (role) => {
      actAs("admin");
      const id = await add();
      actAs(role);
      const result = await (await actions()).editMetricDefinition(
        {
          id,
          name: "Trials started",
          unit: "count",
          link: "https://analytics.example.test/trials-v2",
          howCounted: trialStarts.howCounted,
        },
        context(),
      );
      expect(result).toEqual({ ok: true });
      expect(await named("Trials started")).toMatchObject({
        id,
        link: "https://analytics.example.test/trials-v2",
        howCounted: trialStarts.howCounted,
      });
      const history = await historyOf(id);
      expect(history).toHaveLength(2);
      expect(history[1]).toMatchObject({
        revision: 2,
        kind: "edited",
        authorId: ROLES[role][0],
        before: {
          name: "Trial starts",
          unit: "count",
          link: "https://analytics.example.test/trials",
          howCounted: "Trials started per week.",
        },
        after: {
          name: "Trials started",
          unit: "count",
          link: "https://analytics.example.test/trials-v2",
          howCounted: "Trials started per week.",
        },
      });
      expect(history[1].createdAt.getTime()).toBeGreaterThanOrEqual(history[0].createdAt.getTime());
    },
  );

  // #318, #288: a saved definition is read-only; a metric saved without one gets one once ("Add how it's counted").
  it("refuses to replace or clear a saved definition, and changes nothing", async () => {
    const id = await add();
    const { editMetricDefinition } = await actions();
    for (const howCounted of ["Trials started per day.", ""]) {
      expect(await editMetricDefinition({ ...trialStarts, id, howCounted }, context())).toEqual({
        error:
          "This metric’s definition is saved and can’t change. To measure something different, create a new metric.",
        fields: {
          howCounted:
            "This metric’s definition is saved and can’t change. To measure something different, create a new metric.",
        },
      });
    }
    expect(await named("Trial starts")).toMatchObject({ id, howCounted: trialStarts.howCounted });
    expect(await historyOf(id)).toHaveLength(1);
  });

  it("adds how it's counted to a metric saved without it, once", async () => {
    const id = await add({ ...trialStarts, howCounted: "" });
    const { editMetricDefinition } = await actions();
    expect(
      await editMetricDefinition(
        { ...trialStarts, id, howCounted: "Number of times “Trial started” happens during the measurement period." },
        context(),
      ),
    ).toEqual({ ok: true });
    expect(await named("Trial starts")).toMatchObject({
      id,
      howCounted: "Number of times “Trial started” happens during the measurement period.",
    });
    expect((await historyOf(id))[1]).toMatchObject({
      kind: "edited",
      before: { howCounted: null },
      after: { howCounted: "Number of times “Trial started” happens during the measurement period." },
    });
    expect(await editMetricDefinition({ ...trialStarts, id, howCounted: "Something else." }, context())).toHaveProperty(
      "fields.howCounted",
    );
  });

  it("changes the unit of a definition no Request uses", async () => {
    const id = await add();
    expect(await (await actions()).editMetricDefinition({ ...trialStarts, id, unit: "percent" }, context())).toEqual({
      ok: true,
    });
    expect((await named("Trial starts")).unit).toBe("percent");
    expect((await historyOf(id))[1]).toMatchObject({ before: { unit: "count" }, after: { unit: "percent" } });
  });

  it("edits a starter metric Lane added", async () => {
    await seedStarterMetrics(connection, orgId);
    const conversion = (await active()).find((definition) => definition.name === "Conversion rate")!;
    expect(
      await (await actions()).editMetricDefinition(
        {
          id: conversion.id,
          name: "Checkout conversion",
          unit: "percent",
          link: "https://analytics.example.test/checkout",
          howCounted: conversion.howCounted,
        },
        context(),
      ),
    ).toEqual({ ok: true });
    expect((await historyOf(conversion.id)).map((entry) => [entry.kind, entry.authorId])).toEqual([
      ["created", null],
      ["edited", MEMBER],
    ]);
  });

  it("records nothing when nothing changed", async () => {
    const id = await add();
    expect(
      await (await actions()).editMetricDefinition({ ...trialStarts, id, name: " Trial starts " }, context()),
    ).toEqual({ ok: true });
    expect(await historyOf(id)).toHaveLength(1);
  });

  it("lets a definition change the case of its own name, but not take another active definition's name", async () => {
    const id = await add();
    await add({ name: "Signups", unit: "count" });
    const { editMetricDefinition } = await actions();
    expect(await editMetricDefinition({ ...trialStarts, id, name: "Trial Starts" }, context())).toEqual({ ok: true });
    expect(await editMetricDefinition({ ...trialStarts, id, name: "signups" }, context())).toMatchObject({
      error: "A metric called “Signups” already exists. Use that one, or choose another name.",
    });
    expect((await named("Trial Starts")).id).toBe(id);
    expect(await historyOf(id)).toHaveLength(2);
  });

  it("refuses a Guest, and a definition from another workspace", async () => {
    const id = await add();
    const { editMetricDefinition } = await actions();
    actAs("guest");
    expect(await editMetricDefinition({ ...trialStarts, id, name: "Guest edit" }, context())).toEqual({
      error: "You can’t change the Metrics library in this workspace.",
    });
    const mine = orgId;
    orgId = `${PREFIX}${++workspaces}`;
    await connection`insert into organizations (id,name,slug) values (${orgId},'Other metrics',${orgId.replaceAll("_", "-")})`;
    actAs("admin");
    expect(await editMetricDefinition({ ...trialStarts, id, name: "Their edit" }, context())).toEqual({
      error: "That metric isn’t in this workspace.",
    });
    expect(await editMetricDefinition({ ...trialStarts, id: "not-an-id", name: "Their edit" }, context())).toEqual({
      error: "That metric isn’t in this workspace.",
    });
    orgId = mine;
    expect((await named("Trial starts")).id).toBe(id);
    expect(await historyOf(id)).toHaveLength(1);
  });
});

describe("Metric definition history", () => {
  it("can't be edited or removed, even directly in the database", async () => {
    const id = await add();
    await (await actions()).editMetricDefinition({ ...trialStarts, id, name: "Trials started" }, context());
    await expect(
      connection`update metric_definition_history set after = '{}'::jsonb where definition_id = ${id}`,
    ).rejects.toThrow("immutable");
    await expect(connection`delete from metric_definition_history where definition_id = ${id}`).rejects.toThrow("kept");
    expect((await historyOf(id)).map((entry) => entry.after.name)).toEqual(["Trial starts", "Trials started"]);
  });

  it("offers no action that edits or removes history", async () => {
    expect(Object.keys(await actions()).sort()).toEqual([
      "addMetricDefinition",
      "addStandardMetricDefinition",
      "archiveMetricDefinition",
      "editMetricDefinition",
      "mergeMetricDefinitions",
      "restoreMetricDefinition",
    ]);
  });
});
