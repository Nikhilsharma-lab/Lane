/**
 * The Inbox email pause (migration 0056), against the real test database: one row in Lane's Postgres says until when
 * Inbox email holds. A failed write never throws; a pause that can't be read answers paused.
 */
import postgres from "postgres";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requireTestDatabase } from "@/test/test-database";
import { createInMemoryEmailPause, emailPause } from "./email-pause";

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

requireTestDatabase(process.env.DATABASE_URL);
const sql = postgres(new URL(process.env.DATABASE_URL!).toString(), { max: 1, onnotice: () => {} });
const pausedUntil = async () =>
  (await sql<{ paused_until: Date }[]>`select paused_until from inbox_email_pause`).map((row) =>
    row.paused_until.toISOString(),
  );

beforeEach(async () => {
  await sql`delete from inbox_email_pause`;
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => {
  database.down = false;
  vi.restoreAllMocks();
});
afterAll(async () => {
  await sql`delete from inbox_email_pause`;
  await sql.end();
});

describe("emailPause.pause", () => {
  it.each([
    ["just after midnight", "2026-11-21T00:00:01.000Z", "2026-11-22T00:00:00.000Z"],
    ["mid-day", "2026-11-21T12:34:56.789Z", "2026-11-22T00:00:00.000Z"],
    ["one second before midnight", "2026-11-21T23:59:59.000Z", "2026-11-22T00:00:00.000Z"],
    ["the last day of a year", "2026-12-31T18:00:00.000Z", "2027-01-01T00:00:00.000Z"],
  ])("records one pause that ends at the next 00:00 UTC (%s)", async (_label, now, end) => {
    await emailPause.pause(new Date(now));
    expect(await pausedUntil()).toEqual([end]);
  });
  it("keeps one row: a later pause moves its end", async () => {
    await emailPause.pause(new Date("2026-11-21T12:00:00.000Z"));
    await emailPause.pause(new Date("2026-11-25T08:00:00.000Z"));
    expect(await pausedUntil()).toEqual(["2026-11-26T00:00:00.000Z"]);
  });
  it("logs one line saying Inbox email is paused for the day", async () => {
    await emailPause.pause(new Date("2026-11-21T12:00:00.000Z"));
    expect(console.info).toHaveBeenCalledTimes(1);
    expect(console.info).toHaveBeenCalledWith("[email-pause] Inbox email is paused for the rest of the UTC day");
    expect(console.error).not.toHaveBeenCalled();
  });
  it("logs once and resolves when the database can't be written, without leaking its details", async () => {
    database.down = true;
    await expect(emailPause.pause(new Date())).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalledTimes(1);
    expect(console.info).not.toHaveBeenCalled();
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("PRIVATE_DATABASE_DETAIL");
    database.down = false;
    expect(await pausedUntil()).toEqual([]);
  });
});

describe("emailPause.isPaused", () => {
  const now = new Date("2026-11-21T12:00:00.000Z");
  it("is false when nothing was ever paused", async () => {
    expect(await emailPause.isPaused(now)).toBe(false);
    expect(console.error).not.toHaveBeenCalled();
  });
  it("holds from the pause until the next 00:00 UTC", async () => {
    await emailPause.pause(now);
    expect(await emailPause.isPaused(now)).toBe(true);
    expect(await emailPause.isPaused(new Date("2026-11-21T23:59:59.000Z"))).toBe(true);
    expect(await emailPause.isPaused(new Date("2026-11-22T00:00:00.000Z"))).toBe(false);
  });
  it("answers paused and logs once when the database can't be read, without leaking its details", async () => {
    database.down = true;
    expect(await emailPause.isPaused(now)).toBe(true);
    expect(console.error).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("PRIVATE_DATABASE_DETAIL");
  });
});

describe("createInMemoryEmailPause", () => {
  it("holds a pause from the moment it is recorded until the next 00:00 UTC, without the database", async () => {
    const pause = createInMemoryEmailPause();
    expect(await pause.isPaused(new Date("2026-11-21T12:00:00.000Z"))).toBe(false);
    await pause.pause(new Date("2026-11-21T12:00:00.000Z"));
    expect(await pause.isPaused(new Date("2026-11-21T12:00:00.000Z"))).toBe(true);
    expect(await pause.isPaused(new Date("2026-11-21T23:59:59.000Z"))).toBe(true);
    expect(await pause.isPaused(new Date("2026-11-22T00:00:00.000Z"))).toBe(false);
    expect(await pausedUntil()).toEqual([]);
  });
  it("keeps each fake's pause to itself", async () => {
    const first = createInMemoryEmailPause();
    await first.pause(new Date("2026-11-21T12:00:00.000Z"));
    expect(await createInMemoryEmailPause().isPaused(new Date("2026-11-21T12:00:00.000Z"))).toBe(false);
  });
});
