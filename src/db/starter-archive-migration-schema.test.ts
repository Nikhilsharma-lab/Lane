import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readMetricDefinitionHistory } from "@/lib/metrics-library";
import { requireTestDatabase } from "@/test/test-database";

// #530: migration 0060 archives each starter metric that no Request's goal or guardrail uses and nobody renamed, with
// a history entry that has no author (Lane's). Its input is src/test/starter-archive-fixtures.sql, applied just before.
const A = "org_starter_archive";
const B = "org_starter_archive_b";
const id = (suffix: string) => `5a000000-0000-4000-8000-00000000${suffix}`;
let sql: ReturnType<typeof postgres>;

beforeAll(() => {
  requireTestDatabase(process.env.DATABASE_URL);
  sql = postgres(process.env.DATABASE_URL!, { max: 1, prepare: false });
});
afterAll(async () => {
  await sql?.end();
});

async function definition(suffix: string) {
  const [row] =
    await sql`select name, archived_at, merged_into_id from metric_definitions where id = ${id(suffix)}::uuid`;
  return row;
}
const history = (orgId: string, suffix: string) => readMetricDefinitionHistory({ orgId }, id(suffix));

describe("Archiving the starter metrics no Request uses", () => {
  it("archives an unused starter that still has its starter name, with a history entry by Lane", async () => {
    expect((await definition("a001")).archived_at).toBeInstanceOf(Date);
    const entries = await history(A, "a001");
    expect(entries.map(({ revision, kind, authorId }) => ({ revision, kind, authorId }))).toEqual([
      { revision: 1, kind: "created", authorId: null },
      { revision: 2, kind: "archived", authorId: null },
    ]);
    expect(entries[1].before).toMatchObject({ name: "Conversion rate", archivedAt: null });
    expect(entries[1].after).toMatchObject({ name: "Conversion rate", archivedAt: expect.any(String) });
  });

  it.each([
    ["used as a goal's main metric", "a002", "Feature adoption rate"],
    ["used only as a guardrail", "a003", "User error rate"],
    ["renamed", "a004", "Support tickets"],
    ["named by an older plan's built-in key", "a005", "Customer satisfaction"],
    ["used through a definition merged into it", "a006", "Median time to convert"],
  ])("leaves a starter %s as it was", async (_, suffix, name) => {
    expect(await definition(suffix)).toEqual({ name, archived_at: null, merged_into_id: null });
    expect((await history(A, suffix)).map((entry) => entry.kind)).not.toContain("archived");
  });

  it("leaves a starter a person already archived with that person's entry only", async () => {
    expect((await definition("a007")).archived_at).toEqual(new Date("2026-11-10T00:00:00Z"));
    const entries = await history(A, "a007");
    expect(entries.map(({ kind, authorId }) => ({ kind, authorId }))).toEqual([
      { kind: "created", authorId: null },
      { kind: "archived", authorId: "user_test_admin_a" },
    ]);
  });

  it("decides in each workspace by that workspace's Requests", async () => {
    expect((await definition("b001")).archived_at).toBeNull();
    expect((await definition("b002")).archived_at).toBeInstanceOf(Date);
    expect((await history(B, "b002")).at(-1)).toMatchObject({ kind: "archived", authorId: null });
  });

  it("allows no author on an archive, and still on no other change but a creation", async () => {
    const [made] =
      await sql`insert into metric_definitions (org_id,name,unit,created_by) values (${A},'Author check','count','user_test_admin_a') returning id`;
    try {
      await sql`insert into metric_definition_history (org_id,definition_id,revision,kind,before,after,author_id)
        values (${A},${made.id},1,'created',null,'{}',null), (${A},${made.id},2,'archived','{}','{}',null)`;
      await expect(
        sql`insert into metric_definition_history (org_id,definition_id,revision,kind,before,after,author_id)
          values (${A},${made.id},3,'edited','{}','{}',null)`,
      ).rejects.toMatchObject({ code: "23514", constraint_name: "metric_definition_history_author_check" });
    } finally {
      await sql`delete from metric_definitions where id = ${made.id}`;
    }
  });
});
