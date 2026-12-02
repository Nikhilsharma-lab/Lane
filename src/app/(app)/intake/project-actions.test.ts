import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "@/lib/session";

const boundary = vi.hoisted(() => ({
  session: { userId: "user_member", orgId: "org_a", role: "member" } as Session,
  queries: [] as { sql: string; params: unknown[] }[],
  responses: [] as unknown[][][],
}));
vi.mock("@/lib/session", () => ({ readSession: async () => boundary.session }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/db", async () => {
  const { drizzle } = await import("drizzle-orm/pg-proxy");
  const schema = await import("@/db/schema");
  return {
    ...schema,
    db: drizzle(
      async (sql, params) => {
        boundary.queries.push({ sql, params });
        return { rows: boundary.responses.shift() ?? [] };
      },
      { schema },
    ),
  };
});

const PROJECT = ["00000000-0000-4000-a000-000000000001", "Website", null];

beforeEach(() => {
  boundary.session = { userId: "user_member", orgId: "org_a", role: "member" };
  boundary.queries = [];
  boundary.responses = [];
});

describe("Project actions", () => {
  it.each(["guest", "viewer"] as const)("refuses Project deletion for %s", async (role) => {
    const actions = await import("./project-actions");
    boundary.session.role = role;
    expect(typeof actions.deleteProject).toBe("function");
    expect(await actions.deleteProject(PROJECT[0]!, { orgId: "org_a" })).toMatchObject({ success: false });
    expect(boundary.queries).toHaveLength(0);
  });
  it("refuses a forged workspace and invalid Project before querying", async () => {
    const actions = await import("./project-actions");
    expect(typeof actions.deleteProject).toBe("function");
    expect(await actions.deleteProject(PROJECT[0]!, { orgId: "org_b" })).toMatchObject({ success: false });
    expect(await actions.deleteProject("none", { orgId: "org_a" })).toMatchObject({ success: false });
    expect(boundary.queries).toHaveLength(0);
  });
  it("rejects a different active workspace without querying", async () => {
    const { listProjects, createProject } = await import("./project-actions");
    expect(await listProjects({ orgId: "org_b" })).toMatchObject({ success: false, error: { code: "validation" } });
    expect(await createProject({ name: "Website" }, { orgId: "org_b" })).toMatchObject({ success: false });
    expect(boundary.queries).toHaveLength(0);
  });
  it("lists only the active workspace", async () => {
    const { listProjects } = await import("./project-actions");
    boundary.responses = [[PROJECT]];
    expect(await listProjects({ orgId: "org_a" })).toEqual({
      success: true,
      projects: [{ id: PROJECT[0], name: "Website", description: null }],
    });
    expect(boundary.queries[0].sql).toContain('"projects"."org_id" = $1');
    expect(boundary.queries[0].params).toEqual(["org_a"]);
  });
  it("restricts guest lists to created or own-Request-referenced projects", async () => {
    const { listProjects } = await import("./project-actions");
    boundary.session.role = "guest";
    await listProjects({ orgId: "org_a" });
    const query = boundary.queries[0];
    expect(query.sql).toContain('"projects"."created_by"');
    expect(query.sql).toContain('"requests"."created_by"');
    expect(query.sql).toContain('"requests"."org_id"');
    expect(query.sql).toContain('"requests"."project_id" = "projects"."id"');
    expect(query.params).toEqual(["org_a", "user_member", "org_a", "user_member"]);
  });
  it("allows a guest to create with session identity and normalized input", async () => {
    const { createProject } = await import("./project-actions");
    boundary.session.role = "guest";
    boundary.responses = [[PROJECT]];
    const result = await createProject({ name: "  Website   ", createdBy: "forged" } as { name: string }, {
      orgId: "org_a",
    });
    expect(result).toMatchObject({ success: true, project: { name: "Website" } });
    expect(boundary.queries[0].params).toContain("user_member");
    expect(boundary.queries[0].params).not.toContain("forged");
    expect(boundary.queries[0].params).toContain("Website");
  });
  it("rejects blank names before database work", async () => {
    const { createProject } = await import("./project-actions");
    expect(await createProject({ name: "  " }, { orgId: "org_a" })).toMatchObject({
      success: false,
      error: { code: "validation", field: "name" },
    });
    expect(boundary.queries).toHaveLength(0);
  });
  // #269 (A19): an existing name is a refusal that names the Project as stored, never the old Project as a success.
  it("refuses a name that exists in other capitals, naming the Project as it is stored", async () => {
    const { createProject } = await import("./project-actions");
    boundary.responses = [[], [PROJECT]];
    // The answer carries the Project it found, so the New Request composer can pick it quietly (as before Build 4).
    expect(await createProject({ name: "website" }, { orgId: "org_a" })).toEqual({
      success: false,
      error: {
        code: "duplicate",
        field: "name",
        message: "A Project called Website already exists. Choose another name.",
      },
      existing: { id: PROJECT[0], name: "Website", description: null },
    });
    expect(boundary.queries[0].sql).toContain("on conflict do nothing");
    expect(boundary.queries[1].sql).toContain("lower(");
    expect(boundary.queries).toHaveLength(2);
  });
  it("gives two people creating the same name at once one Project and one duplicate answer", async () => {
    const { createProject } = await import("./project-actions");
    // The database's unique name index lets the first insert through and returns nothing for the second.
    boundary.responses = [[PROJECT], [], [PROJECT]];
    const [first, second] = await Promise.all([
      createProject({ name: "Website" }, { orgId: "org_a" }),
      createProject({ name: "WEBSITE" }, { orgId: "org_a" }),
    ]);
    expect(first).toEqual({ success: true, project: { id: PROJECT[0], name: "Website", description: null } });
    expect(second).toEqual({
      success: false,
      error: {
        code: "duplicate",
        field: "name",
        message: "A Project called Website already exists. Choose another name.",
      },
      existing: { id: PROJECT[0], name: "Website", description: null },
    });
  });
  it("keeps the 80-character limit before any database work", async () => {
    const { createProject } = await import("./project-actions");
    expect(await createProject({ name: "a".repeat(81) }, { orgId: "org_a" })).toMatchObject({
      success: false,
      error: { code: "validation", field: "name" },
    });
    expect(await createProject({ name: "a".repeat(80) }, { orgId: "org_a" })).toMatchObject({ success: false });
    expect(boundary.queries.filter((query) => query.sql.startsWith("insert"))).toHaveLength(1);
  });
  it("does not disclose a hidden project on a guest duplicate", async () => {
    const { createProject } = await import("./project-actions");
    boundary.session.role = "guest";
    boundary.responses = [[], []];
    expect(await createProject({ name: "Website" }, { orgId: "org_a" })).toMatchObject({
      success: false,
      error: { code: "conflict" },
    });
    expect(boundary.queries[1].sql).toContain('"requests"."created_by"');
  });
});
