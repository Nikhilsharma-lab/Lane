import { describe, expect, it } from "vitest";

import { aiReviewStandIn } from "./ai-review-stand-in";

// #579: the environment Playwright gives the app it starts on a local database (playwright.config.ts), with the
// made-up .env.local of docs/agents/local-browser-checks.md §2: no KV.
const localE2EApp = () => ({
  LANE_E2E_LOCAL_DATABASE: "1",
  DATABASE_URL: "postgresql://postgres@localhost:5432/lane_test_lane_0123456789abcdef0123",
  BETTER_AUTH_URL: "http://localhost:3400",
  NODE_ENV: "development",
});

// What production and Lane Staging run with (names only; the values are shaped like theirs, never theirs).
const hosted = (vercelEnv: string) => ({
  VERCEL: "1",
  VERCEL_ENV: vercelEnv,
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://postgres.abcdefghijklmnop:pw@aws-0-ap-northeast-1.pooler.supabase.com:6543/postgres",
  BETTER_AUTH_URL: "https://app.uselane.app",
  KV_REST_API_URL: "https://example.upstash.io",
  KV_REST_API_TOKEN: "made-up",
});

describe("the AI review's local stand-in (#579)", () => {
  it("stands in on the app Playwright starts on a local lane_test_* database without KV", () => {
    expect(aiReviewStandIn(localE2EApp())).toBe(true);
    expect(aiReviewStandIn({ ...localE2EApp(), NODE_ENV: "production" })).toBe(true); // LANE_E2E_START=1
    expect(
      aiReviewStandIn({
        ...localE2EApp(),
        DATABASE_URL: "postgres://postgres@127.0.0.1:20432/lane_test_x", // behind LANE_E2E_DB_DELAY_MS's proxy
        BETTER_AUTH_URL: "http://127.0.0.1:3100",
      }),
    ).toBe(true);
  });

  it("never stands in without LANE_E2E_LOCAL_DATABASE=1", () => {
    for (const flag of [undefined, "", "0", "true", "1 "])
      expect(aiReviewStandIn({ ...localE2EApp(), LANE_E2E_LOCAL_DATABASE: flag })).toBe(false);
  });

  it("never stands in on production or Lane Staging, even with the switch set", () => {
    const flagged = { ...hosted("production"), LANE_E2E_LOCAL_DATABASE: "1" };
    expect(aiReviewStandIn(flagged)).toBe(false);
    // Each of the hosted signs alone is enough: Vercel's own names, KV (production requires it at startup), a hosted
    // database, a hosted sign-in address.
    for (const sign of [
      { VERCEL: "1" },
      { VERCEL_ENV: "production" },
      { VERCEL_ENV: "preview" },
      { KV_REST_API_URL: "https://example.upstash.io" },
      { KV_REST_API_TOKEN: "made-up" },
      { DATABASE_URL: flagged.DATABASE_URL },
      { DATABASE_URL: "postgresql://postgres:pw@db.abcdefghijklmnop.supabase.co:5432/postgres" },
      { BETTER_AUTH_URL: flagged.BETTER_AUTH_URL },
      { BETTER_AUTH_URL: "https://lane-staging.vercel.app" },
    ])
      expect(aiReviewStandIn({ ...localE2EApp(), ...sign }), JSON.stringify(Object.keys(sign))).toBe(false);
  });

  it("refuses a database or sign-in address that isn't plainly a local e2e one", () => {
    for (const DATABASE_URL of [
      undefined,
      "",
      "not a url",
      "postgresql://postgres@localhost:5432/postgres",
      "postgresql://postgres@localhost:5432/lane_test",
      "postgresql://postgres@localhost:5432/lane_test_x?host=db.example.com",
      "postgresql://postgres@localhost.example.com:5432/lane_test_x",
      "mysql://postgres@localhost:5432/lane_test_x",
    ])
      expect(aiReviewStandIn({ ...localE2EApp(), DATABASE_URL }), String(DATABASE_URL)).toBe(false);
    for (const BETTER_AUTH_URL of [
      undefined,
      "",
      "https://localhost:3400",
      "http://localhost.example.com:3400",
      "http://192.168.1.5:3400",
    ])
      expect(aiReviewStandIn({ ...localE2EApp(), BETTER_AUTH_URL }), String(BETTER_AUTH_URL)).toBe(false);
  });
});
