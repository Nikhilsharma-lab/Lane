import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const boundary = vi.hoisted(() => ({ limit: vi.fn(), initialize: vi.fn(), slidingWindow: vi.fn(() => ({})) }));
vi.mock("@upstash/ratelimit", () => ({
  Ratelimit: class {
    static slidingWindow = boundary.slidingWindow;
    constructor() {
      boundary.initialize();
    }
    limit = boundary.limit;
  },
}));
vi.mock("@upstash/redis", () => ({ Redis: class {} }));
const allowed = () => ({
  success: true,
  limit: 5,
  remaining: 4,
  reset: Date.now() + 60_000,
  pending: Promise.resolve(),
});
beforeEach(() => {
  vi.resetModules();
  boundary.limit.mockReset();
  boundary.initialize.mockReset();
  boundary.slidingWindow.mockClear();
  vi.stubEnv("KV_REST_API_URL", "https://fake.upstash.io");
  vi.stubEnv("KV_REST_API_TOKEN", "fake-token");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("checkAiRateLimit", () => {
  it("allows only a successful check and scopes it to the session user", async () => {
    boundary.limit.mockResolvedValue(allowed());
    const { checkAiRateLimit } = await import("./rate-limit");
    expect(await checkAiRateLimit("user-1")).toEqual({ allowed: true, retryAfterMs: 0 });
    expect(boundary.limit).toHaveBeenCalledWith("user-1");
    expect(boundary.slidingWindow).toHaveBeenCalledWith(5, "60 s");
  });
  it("reports a real quota rejection separately from an outage", async () => {
    boundary.limit.mockResolvedValue({ ...allowed(), success: false, remaining: 0, reset: Date.now() + 30_000 });
    const { checkAiRateLimit } = await import("./rate-limit");
    const result = await checkAiRateLimit("user-1");
    expect(result).toMatchObject({ allowed: false, reason: "rate_limited" });
    expect(result.retryAfterMs).toBeGreaterThan(0);
    expect(result.retryAfterMs).toBeLessThanOrEqual(30_000);
  });
  it("rejects the SDK's fail-open timeout response even though success is true", async () => {
    boundary.limit.mockResolvedValue({
      success: true,
      limit: 0,
      remaining: 0,
      reset: 0,
      pending: Promise.resolve(),
      reason: "timeout",
    });
    const { checkAiRateLimit } = await import("./rate-limit");
    expect(await checkAiRateLimit("user-1")).toMatchObject({ allowed: false, reason: "unavailable" });
  });
  it("rejects Redis errors and logs the error's class, HTTP status and a short message", async () => {
    class UpstashError extends Error {
      name = "UpstashError";
      status = 401;
    }
    boundary.limit.mockRejectedValue(new UpstashError('WRONGPASS invalid password, command was: ["evalsha","user-1"]'));
    const { checkAiRateLimit } = await import("./rate-limit");
    expect(await checkAiRateLimit("user-1")).toMatchObject({ allowed: false, reason: "unavailable" });
    expect(console.error).toHaveBeenCalledTimes(1);
    expect(console.error).toHaveBeenCalledWith(
      "[rate-limit] Check failed — AI review unavailable (UpstashError, HTTP 401: WRONGPASS invalid password)",
    );
  });
  it("never logs the KV token, URL or a header, and trims a long message", async () => {
    const leaky = new TypeError(
      "fetch failed for https://fake.upstash.io/evalsha?x=1 with fake-token " +
        "Authorization: Bearer PRIVATE_HEADER_VALUE " +
        "x".repeat(300),
    );
    boundary.limit.mockRejectedValue(leaky);
    const { checkAiRateLimit } = await import("./rate-limit");
    expect(await checkAiRateLimit("user-1")).toMatchObject({ allowed: false, reason: "unavailable" });
    const [line] = vi.mocked(console.error).mock.calls[0] as [string];
    expect(line).toMatch(/^\[rate-limit\] Check failed — AI review unavailable \(TypeError: fetch failed for /);
    for (const secret of ["fake.upstash.io", "fake-token", "PRIVATE_HEADER_VALUE", "Bearer"]) {
      expect(line).not.toContain(secret);
    }
    expect(line.slice(line.indexOf(": ") + 2).length).toBeLessThanOrEqual(121);
  });
  it("logs only the kind of thing thrown when it isn't an Error", async () => {
    boundary.limit.mockRejectedValue("fake-token");
    const { checkAiRateLimit } = await import("./rate-limit");
    expect(await checkAiRateLimit("user-1")).toMatchObject({ allowed: false, reason: "unavailable" });
    expect(console.error).toHaveBeenCalledWith(
      "[rate-limit] Check failed — AI review unavailable (a string, not an Error)",
    );
  });
  it.each(["KV_REST_API_URL", "KV_REST_API_TOKEN"])("rejects missing %s before making a provider call", async (key) => {
    vi.stubEnv(key, "");
    const { checkAiRateLimit } = await import("./rate-limit");
    expect(await checkAiRateLimit("user-1")).toMatchObject({ allowed: false, reason: "unavailable" });
    expect(boundary.limit).not.toHaveBeenCalled();
  });
  it("returns a recoverable outage when limiter initialization fails", async () => {
    boundary.initialize.mockImplementation(() => {
      throw new Error("INVALID_CONFIG");
    });
    const { checkAiRateLimit } = await import("./rate-limit");
    expect(await checkAiRateLimit("user-1")).toMatchObject({ allowed: false, reason: "unavailable" });
    expect(boundary.limit).not.toHaveBeenCalled();
  });
});

// #579: the app Playwright starts on a local lane_test_* database, with the made-up .env.local (no KV).
function asLocalE2EApp() {
  vi.stubEnv("KV_REST_API_URL", "");
  vi.stubEnv("KV_REST_API_TOKEN", "");
  vi.stubEnv("VERCEL", "");
  vi.stubEnv("VERCEL_ENV", "");
  vi.stubEnv("LANE_E2E_LOCAL_DATABASE", "1");
  vi.stubEnv("DATABASE_URL", "postgresql://postgres@localhost:5432/lane_test_lane_0123456789abcdef0123");
  vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3400");
}

describe("checkAiRateLimit's local stand-in (#579)", () => {
  it("keeps the same five reviews a minute per person, with no Upstash call", async () => {
    asLocalE2EApp();
    vi.useFakeTimers({ now: new Date("2026-12-11T09:00:00Z") });
    try {
      const { checkAiRateLimit } = await import("./rate-limit");
      for (let review = 0; review < 5; review++)
        expect(await checkAiRateLimit("user-1")).toEqual({ allowed: true, retryAfterMs: 0 });
      vi.advanceTimersByTime(20_000);
      expect(await checkAiRateLimit("user-1")).toEqual({
        allowed: false,
        reason: "rate_limited",
        retryAfterMs: 40_000,
      });
      // Someone else has their own five.
      expect(await checkAiRateLimit("user-2")).toEqual({ allowed: true, retryAfterMs: 0 });
      vi.advanceTimersByTime(40_000);
      expect(await checkAiRateLimit("user-1")).toEqual({ allowed: true, retryAfterMs: 0 });
      expect(boundary.initialize).not.toHaveBeenCalled();
      expect(boundary.limit).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ["Vercel's production", { VERCEL: "1", VERCEL_ENV: "production" }],
    ["a hosted database", { DATABASE_URL: "postgresql://postgres:pw@db.abcdefghijklmnop.supabase.co:5432/postgres" }],
    ["a hosted sign-in address", { BETTER_AUTH_URL: "https://app.uselane.app" }],
  ])("with the switch set on %s and no KV, AI review stays unavailable", async (_, hosted) => {
    asLocalE2EApp();
    for (const [name, value] of Object.entries(hosted)) vi.stubEnv(name, value);
    const { checkAiRateLimit } = await import("./rate-limit");
    expect(await checkAiRateLimit("user-1")).toMatchObject({ allowed: false, reason: "unavailable" });
    expect(console.error).toHaveBeenCalledWith(
      "[rate-limit] KV_REST_API_URL / KV_REST_API_TOKEN missing — AI review unavailable",
    );
  });

  it("with KV set, the switch changes nothing: Upstash decides", async () => {
    asLocalE2EApp();
    vi.stubEnv("KV_REST_API_URL", "https://fake.upstash.io");
    vi.stubEnv("KV_REST_API_TOKEN", "fake-token");
    boundary.limit.mockResolvedValue({ ...allowed(), success: false, remaining: 0, reset: Date.now() + 30_000 });
    const { checkAiRateLimit } = await import("./rate-limit");
    expect(await checkAiRateLimit("user-1")).toMatchObject({ allowed: false, reason: "rate_limited" });
    expect(boundary.limit).toHaveBeenCalledWith("user-1");
  });
});
