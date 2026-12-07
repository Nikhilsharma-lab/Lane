import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { requireTestDatabase } from "@/test/test-database";

// #530: a new workspace's Metrics library starts empty. Seam: the popup's read of the library, called directly on the
// real test database with the session seam faked; what the workspace has saved is read back by SQL.
const ORG = "org_empty_metrics_library";
const MEMBER = "user_empty_metrics_library";
const session = vi.hoisted(() => ({
  userId: "user_empty_metrics_library",
  orgId: "org_empty_metrics_library",
  role: "member",
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/session", () => ({ readSession: async () => ({ ...session }) }));

let sql: ReturnType<typeof postgres>;

beforeAll(async () => {
  requireTestDatabase(process.env.DATABASE_URL);
  sql = postgres(process.env.DATABASE_URL!, { max: 1, prepare: false });
  await sql`insert into organizations (id,name,slug) values (${ORG},'Empty metrics library','empty-metrics-library')`;
  await sql`insert into profiles (id,full_name,email) values (${MEMBER},'Eve Empty','empty-metrics-library@example.test')`;
});
afterAll(async () => {
  if (!sql) return;
  await sql`delete from organizations where id=${ORG}`;
  await sql`delete from profiles where id=${MEMBER}`;
  await sql.end();
});

describe("a new workspace's Metrics library", () => {
  it("offers no metrics on its first read, and the read fills nothing", async () => {
    const { listPredictionMetrics } = await import("./metric-actions");
    const choices = await listPredictionMetrics({ impact: null }, { orgId: ORG });
    if ("error" in choices) throw new Error(choices.error);
    expect(choices.metrics).toEqual([]);
    expect(await sql`select name from metric_definitions where org_id=${ORG}`).toHaveLength(0);
    expect(await sql`select revision from metric_definition_history where org_id=${ORG}`).toHaveLength(0);
  });
});
