/**
 * The AI review limit (migration 0056), against the real test database: at most 5 reviews in any 60 seconds per
 * person, counted in Lane's Postgres. A database that can't answer stops the review rather than allow it.
 */
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requireTestDatabase } from "@/test/test-database";
import { checkAiRateLimit } from "./rate-limit";

/** Every property of the app's database client throws, for as long as a test says so. */
const database = vi.hoisted(() => ({ down: false }));
vi.mock("@/db", async (original) => {
  const real = await original<typeof import("@/db")>();
  return {
    ...real,
    db: new Proxy(real.db, {
      get(target, prop) {
        if (database.down) throw new Error("PRIVATE_DATABASE_DETAIL");
        return Reflect.get(target, prop);
      },
    }),
  };
});

const PREFIX = "rate_limit_test_";
const person = () => `${PREFIX}${randomUUID()}`;
requireTestDatabase(process.env.DATABASE_URL);
const sql = postgres(new URL(process.env.DATABASE_URL!).toString(), { max: 1, onnotice: () => {} });

/** Reviews `userId` was allowed `secondsAgo` seconds before now. */
async function reviewed(userId: string, secondsAgo: number, times = 1) {
  for (let i = 0; i < times; i++)
    await sql`insert into ai_review_attempts (user_id, attempted_at) values (${userId}, now() - make_interval(secs => ${secondsAgo}))`;
}
const stored = async (userId: string) =>
  (await sql<{ count: number }[]>`select count(*)::int as count from ai_review_attempts where user_id = ${userId}`)[0]
    .count;

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  database.down = false;
  vi.restoreAllMocks();
});
afterAll(async () => {
  await sql`delete from ai_review_attempts where user_id like ${`${PREFIX}%`}`;
  await sql.end();
});

describe("checkAiRateLimit", () => {
  it("allows 5 reviews in a row, then refuses the sixth with the wait", async () => {
    const userId = person();
    for (let i = 0; i < 5; i++) expect(await checkAiRateLimit(userId)).toEqual({ allowed: true, retryAfterMs: 0 });
    const refused = await checkAiRateLimit(userId);
    expect(refused).toMatchObject({ allowed: false, reason: "rate_limited" });
    expect(refused.retryAfterMs).toBeGreaterThan(55_000);
    expect(refused.retryAfterMs).toBeLessThanOrEqual(60_000);
    expect(await stored(userId)).toBe(5);
    expect(console.error).not.toHaveBeenCalled();
  });

  it("counts each person's reviews apart", async () => {
    const full = person();
    await reviewed(full, 1, 5);
    expect(await checkAiRateLimit(full)).toMatchObject({ allowed: false, reason: "rate_limited" });
    expect(await checkAiRateLimit(person())).toEqual({ allowed: true, retryAfterMs: 0 });
  });

  it("is a sliding window: the wait runs until the oldest review in the last minute is a minute old", async () => {
    const userId = person();
    await reviewed(userId, 45);
    await reviewed(userId, 10, 4);
    const refused = await checkAiRateLimit(userId);
    expect(refused).toMatchObject({ allowed: false, reason: "rate_limited" });
    expect(refused.retryAfterMs).toBeGreaterThan(13_000);
    expect(refused.retryAfterMs).toBeLessThanOrEqual(15_000);
  });

  it("forgets reviews more than a minute old, and deletes everyone's", async () => {
    const userId = person();
    const someoneElse = person();
    await reviewed(userId, 61, 5);
    await reviewed(someoneElse, 120, 2);
    expect(await checkAiRateLimit(userId)).toEqual({ allowed: true, retryAfterMs: 0 });
    expect(await stored(userId)).toBe(1);
    expect(await stored(someoneElse)).toBe(0);
    expect(
      await sql`select 1 from ai_review_attempts where attempted_at <= now() - interval '60 seconds'`,
    ).toHaveLength(0);
  });

  it("lets exactly 5 of 12 simultaneous reviews through", async () => {
    const userId = person();
    const results = await Promise.all(Array.from({ length: 12 }, () => checkAiRateLimit(userId)));
    expect(results.filter((result) => result.allowed)).toHaveLength(5);
    expect(results.filter((result) => !result.allowed && result.reason === "rate_limited")).toHaveLength(7);
    expect(await stored(userId)).toBe(5);
  });

  it("stops the review when the database can't answer, with one log line and no database detail", async () => {
    database.down = true;
    expect(await checkAiRateLimit(person())).toEqual({ allowed: false, reason: "unavailable", retryAfterMs: 0 });
    expect(console.error).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("PRIVATE_DATABASE_DETAIL");
  });

  it("allows again once the database recovers", async () => {
    const userId = person();
    database.down = true;
    expect(await checkAiRateLimit(userId)).toMatchObject({ allowed: false, reason: "unavailable" });
    database.down = false;
    expect(await checkAiRateLimit(userId)).toEqual({ allowed: true, retryAfterMs: 0 });
  });
});
