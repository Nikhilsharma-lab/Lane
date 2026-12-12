import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Anthropic's model, replaced so a test can see whether the gate asked it.
const anthropic = vi.hoisted(() => ({ calls: [] as string[] }));
vi.mock("@ai-sdk/anthropic", async () => {
  const { MockLanguageModelV3 } = await import("ai/test");
  return {
    createAnthropic: () => (modelId: string) =>
      new MockLanguageModelV3({
        doGenerate: async () => {
          anthropic.calls.push(modelId);
          return {
            content: [
              {
                type: "text" as const,
                text: JSON.stringify({
                  classification: "solution",
                  reframedProblem: "Buyers can't choose a delivery slot at checkout.",
                  extractedSolution: null,
                }),
              },
            ],
            finishReason: { unified: "stop" as const, raw: undefined },
            usage: {
              inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
              outputTokens: { total: 1, text: 1, reasoning: 0 },
            },
            warnings: [],
          };
        },
      }),
  };
});

const input = { title: "Add a dropdown", description: "Add a dropdown to the checkout page." };

beforeEach(() => {
  anthropic.calls = [];
  vi.stubEnv("KV_REST_API_URL", "");
  vi.stubEnv("KV_REST_API_TOKEN", "");
  vi.stubEnv("VERCEL", "");
  vi.stubEnv("VERCEL_ENV", "");
  vi.stubEnv("LANE_E2E_LOCAL_DATABASE", "1");
  vi.stubEnv("DATABASE_URL", "postgresql://postgres@localhost:5432/lane_test_lane_0123456789abcdef0123");
  vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3400");
});
afterEach(() => vi.unstubAllEnvs());

describe("triageRequest's local stand-in (#579)", () => {
  it("on the local e2e app, answers Problem, keeping the submitter's words, without asking Anthropic", async () => {
    const { triageRequest } = await import("./triage");
    expect(await triageRequest(input)).toEqual({
      ok: true,
      triage: { classification: "problem", reframedProblem: null, extractedSolution: null },
    });
    expect(anthropic.calls).toEqual([]);
  });

  it("on the local e2e app, refuses keyboard mashing that starts with asdf as unclear, so e2e can walk the refusal", async () => {
    const { triageRequest } = await import("./triage");
    expect(await triageRequest({ title: "asdf qwer", description: "lkjh poiu zxcv mnbv qwerty uiop" })).toEqual({
      ok: false,
      kind: "unclear",
    });
    // Only the title decides: a real Request that mentions it in its description is still a Problem.
    expect(
      await triageRequest({ title: "Shortcut hint is wrong", description: "The hint says asdf instead of the keys." }),
    ).toMatchObject({ ok: true, triage: { classification: "problem" } });
    expect(anthropic.calls).toEqual([]);
  });

  it('on the local e2e app, answers Solution for a title starting "Make the button", so e2e can walk the reframe', async () => {
    const { triageRequest } = await import("./triage");
    expect(
      await triageRequest({ title: "Make the button bigger", description: "Make the pay button bigger on checkout." }),
    ).toEqual({
      ok: true,
      triage: {
        classification: "solution",
        reframedProblem: "Buyers can’t find how to pay at checkout.",
        extractedSolution: null,
      },
    });
    // Only the title decides.
    expect(
      await triageRequest({ title: "Checkout drop-off", description: "Make the button bigger, people miss it." }),
    ).toMatchObject({ ok: true, triage: { classification: "problem" } });
    expect(anthropic.calls).toEqual([]);
  });

  it.each([
    ["production", { VERCEL: "1", VERCEL_ENV: "production", KV_REST_API_URL: "https://x", KV_REST_API_TOKEN: "t" }],
    ["a preview", { VERCEL: "1", VERCEL_ENV: "preview" }],
    ["a hosted database", { DATABASE_URL: "postgresql://postgres:pw@db.abcdefghijklmnop.supabase.co:5432/postgres" }],
    ["a local app with KV", { KV_REST_API_URL: "https://x", KV_REST_API_TOKEN: "t" }],
  ])("on %s, with the switch set, the gate asks Claude Haiku 4.5 as always", async (_, env) => {
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
    const { triageRequest } = await import("./triage");
    expect(await triageRequest(input)).toMatchObject({ ok: true, triage: { classification: "solution" } });
    expect(anthropic.calls).toEqual(["claude-haiku-4-5"]);
  });
});
