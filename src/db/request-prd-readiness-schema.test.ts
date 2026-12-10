import { requireTestDatabase } from "@/test/test-database";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// #534 (#497, clause approved on #496): a measured Request needs a PRD before pickup. The pickup update's guard is
// request_measurement_ready(), so a race past the action's own check still meets it.
const LINK = "https://docs.example.test/prd";
const measurement = { audience: "all", platform: "all", windowDays: 30, exactDates: false, startDate: "", endDate: "" };
const metric = {
  kind: "measurement",
  version: 2,
  primary: { key: "conversion", name: "", unit: "percent", current: 0, target: null, noBaseline: false, check: "" },
  measurement,
  guardrails: [],
};
const check = {
  ...metric,
  version: 5,
  primary: {
    ...metric.primary,
    key: "check",
    unit: "",
    current: null,
    check: "custom",
    checkDetails: { result: "Download an invoice", steps: "Open an order.", pass: "A PDF opens." },
  },
};
const legacyMetric = {
  kind: "metric",
  metric: "Signup completion",
  baseline: null,
  target: 70,
  unit: "%",
  source: "Signup funnel",
  reviewAfterDays: 30,
};
let connection: ReturnType<typeof postgres>;

beforeAll(() => {
  requireTestDatabase(process.env.DATABASE_URL);
  connection = postgres(process.env.DATABASE_URL!, { max: 1, prepare: false });
});
afterAll(() => connection?.end());

const ready = async (impact: object | null, prdUrl: string | null, prdAttachmentId: string | null) => {
  const [row] =
    await connection`select public.request_measurement_ready(${impact ? connection.json(impact as never) : null}::jsonb, null, ${prdUrl}, ${prdAttachmentId}::uuid) as ready`;
  return row.ready as boolean;
};

describe("request_measurement_ready() and the PRD", () => {
  it.each([
    ["a Metric goal", metric],
    ["a Pass/fail check", check],
    ["a Metric goal saved before the measurement plan", legacyMetric],
  ])("refuses %s without a PRD, and accepts it with a link or a file", async (_, goal) => {
    expect(await ready(goal, null, null)).toBe(false);
    expect(await ready(goal, LINK, null)).toBe(true);
    expect(await ready(goal, null, randomUUID())).toBe(true);
  });

  it("needs no PRD for No measurable impact, and a PRD changes nothing for it", async () => {
    expect(await ready(null, null, null)).toBe(true);
    expect(await ready(null, LINK, null)).toBe(true);
  });

  it("still refuses an incomplete plan that has a PRD", async () => {
    const missing = { ...metric, primary: { ...metric.primary, current: null } };
    expect(await ready(missing, LINK, null)).toBe(false);
  });

  // 0061 (#544 part 4): once #523 served production, the two-argument function the app before #523 called went, so
  // readiness is only ever checked with the PRD.
  it("has only the four-argument function: a call without the PRD finds no function", async () => {
    const functions = await connection`
      select pg_get_function_identity_arguments(p.oid) as args from pg_proc p
      join pg_namespace s on s.oid = p.pronamespace
      where s.nspname = 'public' and p.proname = 'request_measurement_ready'`;
    expect(functions.map((row) => row.args)).toEqual([
      "impact jsonb, request_type text, prd_url text, prd_attachment_id uuid",
    ]);
    await expect(
      connection`select public.request_measurement_ready(${connection.json(metric as never)}::jsonb, null::text) as ready`,
    ).rejects.toMatchObject({ code: "42883" });
  });
});
