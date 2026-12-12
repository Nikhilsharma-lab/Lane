import { describe, expect, it } from "vitest";

import { normalizeTriageOutput } from "./triage";

describe("Intake triage output boundary", () => {
  it("preserves original wording for a problem even if the model rewrites it", () => {
    expect(
      normalizeTriageOutput({
        classification: "problem",
        reframedProblem: "People cannot efficiently locate saved work after returning.",
        extractedSolution: null,
      }),
    ).toEqual({
      classification: "problem",
      reframedProblem: null,
      extractedSolution: null,
    });
  });

  it("drops the suggested change Haiku adds to a solution, since the submitter's words already are one", () => {
    expect(
      normalizeTriageOutput({
        classification: "solution",
        reframedProblem: "People don't notice the checkout button, so fewer of them complete their purchase.",
        extractedSolution: "Increase the checkout button size and change its color to green.",
      }),
    ).toEqual({
      classification: "solution",
      reframedProblem: "People don't notice the checkout button, so fewer of them complete their purchase.",
      extractedSolution: null,
    });
  });

  it("refuses text nobody could read, keeping none of the model's words, so it is never a saved classification", () => {
    expect(
      normalizeTriageOutput({
        classification: "unclear",
        reframedProblem: "The request doesn't describe a recognisable problem or need.",
        extractedSolution: null,
      }),
    ).toEqual({ classification: "unclear" });
    expect(
      normalizeTriageOutput({
        classification: "unclear",
        reframedProblem: "The request doesn't describe a recognisable problem or need.",
        extractedSolution: "asdf",
      }),
    ).toEqual({ classification: "unclear" });
  });

  it("keeps the strict contract for hybrid outcomes", () => {
    expect(() =>
      normalizeTriageOutput({
        classification: "hybrid",
        reframedProblem: "People cannot find saved work.",
        extractedSolution: null,
      }),
    ).toThrow();
  });
});

import { APICallError } from "ai";
import { MockLanguageModelV3 } from "ai/test";
import { createTriage } from "./triage";

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};
const answer = (text: string) => ({
  content: [{ type: "text" as const, text }],
  finishReason: { unified: "stop" as const, raw: undefined },
  usage,
  warnings: [],
});
const input = { title: "Add a dropdown", description: "Add a dropdown to the checkout page." };
const triageWith = (
  doGenerate: ConstructorParameters<typeof MockLanguageModelV3>[0] extends infer O
    ? O extends { doGenerate?: infer G }
      ? G
      : never
    : never,
  timeoutMs = 1_000,
) => createTriage({ model: new MockLanguageModelV3({ doGenerate }), timeoutMs })(input);

describe("the AI check against a model", () => {
  it("returns the triage the model gives", async () => {
    const outcome = await triageWith(
      answer(
        JSON.stringify({
          classification: "solution",
          reframedProblem: "Buyers can't choose a delivery slot at checkout.",
          extractedSolution: null,
        }),
      ),
    );
    expect(outcome).toEqual({
      ok: true,
      triage: {
        classification: "solution",
        reframedProblem: "Buyers can't choose a delivery slot at checkout.",
        extractedSolution: null,
      },
    });
  });
  it("holds the model to writing a problem for every classification", async () => {
    let schema: unknown;
    await triageWith(async (options) => {
      schema = options.responseFormat?.type === "json" ? options.responseFormat.schema : undefined;
      return answer("not json");
    });
    expect(schema).toMatchObject({
      required: expect.arrayContaining(["classification", "reframedProblem", "extractedSolution"]),
      properties: { reframedProblem: { type: "string" } },
    });
    expect(JSON.stringify((schema as { properties: object }).properties)).not.toMatch(
      /"reframedProblem":\{[^}]*"null"/,
    );
  });
  it.each([
    // Haiku 4.5's answers while the problem was optional (live, 2026-12-12): "Review unavailable" for the requester.
    [
      "Make the button bigger",
      {
        classification: "solution",
        reframedProblem: null,
        extractedSolution:
          "Increase the checkout button size and change its color to green to encourage users to click it.",
      },
    ],
    ["Change the header color", { classification: "solution", reframedProblem: null, extractedSolution: null }],
  ])("refuses a solution without a problem (%s), which the schema no longer lets Haiku write", async (_, raw) => {
    expect(await triageWith(answer(JSON.stringify(raw)))).toMatchObject({ ok: false, kind: "malformed" });
  });
  it("accepts a solution Haiku answers with a suggested change too, keeping only the problem", async () => {
    const outcome = await triageWith(
      answer(
        JSON.stringify({
          classification: "solution",
          reframedProblem: "People don't notice the checkout button, so fewer of them complete their purchase.",
          extractedSolution: "Change the header color to blue and make the logo bigger.",
        }),
      ),
    );
    expect(outcome).toEqual({
      ok: true,
      triage: {
        classification: "solution",
        reframedProblem: "People don't notice the checkout button, so fewer of them complete their purchase.",
        extractedSolution: null,
      },
    });
  });
  it("discards the problem the model must write for a problem", async () => {
    const outcome = await triageWith(
      answer(
        JSON.stringify({
          classification: "problem",
          reframedProblem: "Mobile buyers can't find how to pay, so many leave at the payment step.",
          extractedSolution: null,
        }),
      ),
    );
    expect(outcome).toEqual({
      ok: true,
      triage: { classification: "problem", reframedProblem: null, extractedSolution: null },
    });
  });
  it("lets the model answer unclear, with the approved rule in its prompt", async () => {
    let schema: unknown;
    let prompt = "";
    await triageWith(async (options) => {
      schema = options.responseFormat?.type === "json" ? options.responseFormat.schema : undefined;
      prompt = JSON.stringify(options.prompt);
      return answer("not json");
    });
    expect(schema).toMatchObject({
      properties: { classification: { enum: ["problem", "solution", "hybrid", "unclear"] } },
    });
    expect(prompt).toContain(
      JSON.stringify(
        `- "unclear": The title and description don't describe any recognisable problem, need or change: random characters, keyboard mashing, placeholder text ("test", "asdf"), or words with no product meaning. Use it only when no reasonable reader could tell what the request is about. Short or vague requests that still name something ("Checkout is confusing") are NOT unclear; classify them as usual. When in doubt, do not choose unclear.`,
      ).slice(1, -1),
    );
  });
  it("answers unclear as the gate's refusal, never as a triage to sign or save", async () => {
    const outcome = await triageWith(
      answer(
        JSON.stringify({
          classification: "unclear",
          reframedProblem: "The request doesn't describe a recognisable problem or need.",
          extractedSolution: null,
        }),
      ),
    );
    expect(outcome).toEqual({ ok: false, kind: "unclear" });
  });
  it("says malformed for an answer that isn't the triage shape", async () => {
    expect(await triageWith(answer("not json"))).toMatchObject({ ok: false, kind: "malformed" });
    expect(
      await triageWith(
        answer(
          JSON.stringify({
            classification: "hybrid",
            reframedProblem: "Buyers can't choose a slot.",
            extractedSolution: null,
          }),
        ),
      ),
    ).toMatchObject({ ok: false, kind: "malformed" });
  });
  it("gives up after the timeout and says so", async () => {
    const outcome = await triageWith(
      async ({ abortSignal }) =>
        new Promise((_, reject) => {
          abortSignal?.addEventListener("abort", () =>
            reject(Object.assign(new Error("aborted"), { name: "AbortError" })),
          );
        }),
      20,
    );
    expect(outcome).toMatchObject({ ok: false, kind: "timeout" });
  });
  it("names a provider limit, a provider failure and a lost connection, with the status for the log", async () => {
    const failing = (statusCode: number | undefined) => async () => {
      throw new APICallError({
        message: "provider",
        url: "https://api.test",
        requestBodyValues: {},
        statusCode,
        isRetryable: false,
      });
    };
    expect(await triageWith(failing(429))).toMatchObject({ ok: false, kind: "rate_limited", status: 429 });
    expect(await triageWith(failing(529))).toMatchObject({ ok: false, kind: "provider", status: 529 });
    expect(await triageWith(failing(undefined))).toMatchObject({ ok: false, kind: "network", status: undefined });
  });
});
