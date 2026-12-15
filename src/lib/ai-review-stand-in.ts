import type { LanguageModel } from "ai";
import type { RateLimitResult } from "./rate-limit";

type Env = Record<string, string | undefined>;

const LOCAL_HOSTS = ["localhost", "127.0.0.1"];

/**
 * #579: whether the Intake gate's AI review and its rate limit run on their local stand-ins (src/lib/rate-limit.ts,
 * src/lib/ai/triage.ts) instead of Upstash and Anthropic. Only for the app Playwright starts on a local `lane_test_*`
 * database (LANE_E2E_LOCAL_DATABASE=1, e2e/helpers/safety.ts) with no KV, so a run with made-up keys reaches the
 * review step. docs/agents/local-browser-checks.md §7.
 *
 * Every condition must hold, and each one alone is false on production, Lane Staging and every preview: Vercel sets
 * VERCEL and VERCEL_ENV there, production refuses to start without KV (src/lib/env.ts), and their database and
 * sign-in address are hosted. With KV set, the real limiter and the real AI review run, as before.
 */
export function aiReviewStandIn(env: Env = process.env): boolean {
  if (env.KV_REST_API_URL?.trim() || env.KV_REST_API_TOKEN?.trim()) return false;
  return localE2eApp(env);
}

/**
 * The app Playwright starts on a local `lane_test_*` database, with a local `http://` sign-in address and no Vercel
 * names: false on production, Lane Staging and every preview. #637's Bug reports file through their local stand-in
 * here (src/lib/github-issues.ts), whatever KV says.
 */
export function localE2eApp(env: Env = process.env): boolean {
  if (env.LANE_E2E_LOCAL_DATABASE !== "1") return false;
  if (env.VERCEL || env.VERCEL_ENV) return false;
  const database = parse(env.DATABASE_URL);
  if (
    !database ||
    !["postgres:", "postgresql:"].includes(database.protocol) ||
    !LOCAL_HOSTS.includes(database.hostname) ||
    !/^\/lane_test_\w+$/.test(database.pathname) ||
    database.search ||
    database.hash
  )
    return false;
  const signIn = parse(env.BETTER_AUTH_URL);
  return !!signIn && signIn.protocol === "http:" && LOCAL_HOSTS.includes(signIn.hostname);
}

function parse(value: string | undefined): URL | null {
  try {
    return value ? new URL(value) : null;
  } catch {
    return null;
  }
}

/** A title the stand-in reads as keyboard mashing, so e2e can walk the gate's refusal of unclear text. */
const MASHED_TITLE = /<user_title>\s*asdf\b/i;
/** A title the stand-in reads as a solution, so e2e can walk the reframe and the review's notice (2026-12-12). */
const SOLUTION_TITLE = /<user_title>\s*make the button\b/i;

/**
 * The stand-in for Claude Haiku 4.5 in the gate's check (src/lib/ai/triage.ts): no network, no provider. It answers
 * Problem, the classification that keeps the submitter's own words and invents nothing; the problem statement every
 * answer must carry is discarded for Problem. A title starting "asdf" it answers Unclear, which the gate refuses; one
 * starting "Make the button" it answers Solution, with a fixed problem. The answer still goes through the gate's own
 * parsing and signing.
 */
export const standInTriageModel: Exclude<LanguageModel, string> = {
  specificationVersion: "v3",
  provider: "lane-e2e-stand-in",
  modelId: "problem",
  supportedUrls: {},
  async doGenerate({ prompt }) {
    const asked = prompt
      .flatMap((message) => (message.role === "user" ? message.content : []))
      .map((part) => (part.type === "text" ? part.text : ""))
      .join("");
    const classification = MASHED_TITLE.test(asked) ? "unclear" : SOLUTION_TITLE.test(asked) ? "solution" : "problem";
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify({
            classification,
            reframedProblem:
              classification === "solution"
                ? "Buyers can’t find how to pay at checkout."
                : "The stand-in's problem statement, discarded for Problem and Unclear.",
            extractedSolution: null,
          }),
        },
      ],
      finishReason: { unified: "stop", raw: undefined },
      usage: {
        inputTokens: { total: 0, noCache: 0, cacheRead: 0, cacheWrite: 0 },
        outputTokens: { total: 0, text: 0, reasoning: 0 },
      },
      warnings: [],
    };
  },
  async doStream() {
    throw new Error("[ai-review-stand-in] The gate's check never streams.");
  },
};

const MINUTE_MS = 60_000;
const reviewsBy = new Map<string, number[]>();

/** The stand-in for Upstash's limit: the same reviews in any minute per person, counted in this server's memory. */
export function standInRateLimit(userId: string, perMinute: number, now = Date.now()): RateLimitResult {
  const recent = (reviewsBy.get(userId) ?? []).filter((at) => now - at < MINUTE_MS);
  if (recent.length >= perMinute) {
    reviewsBy.set(userId, recent);
    return { allowed: false, reason: "rate_limited", retryAfterMs: recent[0] + MINUTE_MS - now };
  }
  reviewsBy.set(userId, [...recent, now]);
  return { allowed: true, retryAfterMs: 0 };
}
