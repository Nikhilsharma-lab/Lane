import { describe, expect, it, vi } from "vitest";

import {
  MissingEnvError,
  PRODUCTION_ONLY_ENV_NAMES,
  REQUIRED_ENV_NAMES,
  assertServerEnv,
  checkServerEnv,
  reportServerEnv,
} from "./env";

/** A valid notifications cut-off (#626). */
const CUTOFF = "2027-01-04T09:00:00Z";

// Distinctive values so the "never logs values" assertions are meaningful.
const SENTINEL = "SENTINEL_VALUE_MUST_NOT_LEAK";

function completeEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const name of [
    ...REQUIRED_ENV_NAMES,
    ...PRODUCTION_ONLY_ENV_NAMES,
    "NEXT_PUBLIC_SENTRY_DSN",
    "RESEND_API_KEY",
    "LANE_AUTH_EMAIL_FROM",
  ]) {
    env[name] = `${SENTINEL}_${name}`;
  }
  return env;
}
const withoutAuthEmail = () => ({ ...completeEnv(), RESEND_API_KEY: "", LANE_AUTH_EMAIL_FROM: "" });
/** #579: the app Playwright starts on a local lane_test_* database, with no KV. */
function localE2EAppEnv(): Record<string, string> {
  const env: Record<string, string> = {
    ...completeEnv(),
    LANE_E2E_LOCAL_DATABASE: "1",
    DATABASE_URL: "postgresql://postgres@localhost:5432/lane_test_lane_0123456789abcdef0123",
    BETTER_AUTH_URL: "http://localhost:3400",
  };
  delete env.KV_REST_API_URL;
  delete env.KV_REST_API_TOKEN;
  return env;
}

describe("checkServerEnv", () => {
  it("passes when every name is present", () => {
    const check = checkServerEnv({ env: completeEnv(), vercelEnv: "production" });
    expect(check).toEqual({ ok: true, missing: [], warnings: [] });
  });

  it("needs no Clerk name (#398)", () => {
    const env = completeEnv();
    for (const name of Object.keys(env)) expect(name).not.toMatch(/CLERK/);
    expect(checkServerEnv({ env, vercelEnv: "production" })).toEqual({ ok: true, missing: [], warnings: [] });
  });

  it("lists every missing required name, including empty strings", () => {
    const env = completeEnv();
    delete env.SUPABASE_SECRET_KEY;
    delete env.DATABASE_URL;
    env.TRIAGE_TOKEN_SECRET = "";

    const check = checkServerEnv({ env, vercelEnv: "preview" });
    expect(check.ok).toBe(false);
    expect(check.missing).toEqual(["SUPABASE_SECRET_KEY", "DATABASE_URL", "TRIAGE_TOKEN_SECRET"]);
  });

  it("does not require KV outside production", () => {
    const env = completeEnv();
    delete env.KV_REST_API_URL;
    delete env.KV_REST_API_TOKEN;

    expect(checkServerEnv({ env, vercelEnv: undefined }).ok).toBe(true);
    expect(checkServerEnv({ env, vercelEnv: "preview" }).ok).toBe(true);
    expect(checkServerEnv({ env, vercelEnv: "development" }).ok).toBe(true);
  });

  it("requires KV at production startup so AI review is available", () => {
    const env = completeEnv();
    delete env.KV_REST_API_URL;
    env.KV_REST_API_TOKEN = "";

    const check = checkServerEnv({ env, vercelEnv: "production" });
    expect(check.ok).toBe(false);
    expect(check.missing).toEqual(["KV_REST_API_URL", "KV_REST_API_TOKEN"]);
  });

  it("still refuses to start production without KV when the e2e stand-in's switch is set (#579)", () => {
    // The stand-in (src/lib/ai-review-stand-in.ts) needs KV missing, so production can't start in its shape.
    const env = localE2EAppEnv();

    expect(checkServerEnv({ env, vercelEnv: "production" }).missing).toEqual(["KV_REST_API_URL", "KV_REST_API_TOKEN"]);
    expect(() =>
      reportServerEnv({ env, vercelEnv: "production", nodeEnv: "production", log: { warn: vi.fn() } }),
    ).toThrow(MissingEnvError);
  });

  it("says when AI review runs on its local e2e stand-in (#579)", () => {
    const env = { ...localE2EAppEnv(), RESEND_API_KEY: "", LANE_AUTH_EMAIL_FROM: "" };

    expect(checkServerEnv({ env, vercelEnv: undefined }).warnings).toEqual([
      "LANE_E2E_LOCAL_DATABASE is on with no KV: AI review and its rate limit run on their local stand-ins (src/lib/ai-review-stand-in.ts), with no AI call.",
    ]);
  });

  it("warns, but does not fail, when NEXT_PUBLIC_SENTRY_DSN is missing in production", () => {
    const env = completeEnv();
    delete env.NEXT_PUBLIC_SENTRY_DSN;

    const production = checkServerEnv({ env, vercelEnv: "production" });
    expect(production.ok).toBe(true);
    expect(production.warnings).toHaveLength(1);
    expect(production.warnings[0]).toContain("NEXT_PUBLIC_SENTRY_DSN");

    expect(checkServerEnv({ env, vercelEnv: "preview" }).warnings).toEqual([]);
  });

  it("warns, by name only, when Inbox email is switched on without what it needs (#206)", () => {
    const env = { ...withoutAuthEmail(), LANE_EMAIL_DELIVERY: "1", LANE_NOTIFICATIONS_CUTOFF: CUTOFF };
    const warnings = checkServerEnv({ env, vercelEnv: "preview" }).warnings;
    expect(warnings).toHaveLength(1);
    for (const name of ["RESEND_API_KEY", "LANE_EMAIL_FROM", "CRON_SECRET"]) expect(warnings[0]).toContain(name);
    expect(warnings.join(" ")).not.toContain(SENTINEL);

    // RESEND_API_KEY is shared with auth email, which warns on its own without LANE_AUTH_EMAIL_FROM (#358).
    const complete = {
      ...env,
      RESEND_API_KEY: SENTINEL,
      LANE_EMAIL_FROM: SENTINEL,
      CRON_SECRET: SENTINEL,
      LANE_AUTH_EMAIL_FROM: SENTINEL,
    };
    expect(checkServerEnv({ env: complete, vercelEnv: "preview" }).warnings).toEqual([]);
    // Off by default: nothing to warn about.
    expect(checkServerEnv({ env: completeEnv(), vercelEnv: "preview" }).warnings).toEqual([]);
  });

  it("warns, by name only, when Slack DM is switched on without what it needs (#207)", () => {
    const env = {
      ...completeEnv(),
      LANE_SLACK_DELIVERY: "1",
      SLACK_CLIENT_ID: SENTINEL,
      LANE_NOTIFICATIONS_CUTOFF: CUTOFF,
    };
    const warnings = checkServerEnv({ env, vercelEnv: "preview" }).warnings;
    expect(warnings).toHaveLength(1);
    for (const name of ["SLACK_CLIENT_SECRET", "LANE_SLACK_TOKEN_KEY"]) expect(warnings[0]).toContain(name);
    expect(warnings[0]).not.toContain("SLACK_CLIENT_ID");
    expect(warnings.join(" ")).not.toContain(SENTINEL);
    const complete = { ...env, SLACK_CLIENT_SECRET: SENTINEL, LANE_SLACK_TOKEN_KEY: SENTINEL };
    expect(checkServerEnv({ env: complete, vercelEnv: "preview" }).warnings).toEqual([]);
  });

  // #626, #627: one cut-off for both channels. Missing or not a time, nothing is sent, so it never means "no cut-off".
  it("warns when email or Slack DM is switched on without a cut-off that is a time", () => {
    const email = {
      ...completeEnv(),
      LANE_EMAIL_DELIVERY: "1",
      LANE_EMAIL_FROM: SENTINEL,
      CRON_SECRET: SENTINEL,
    };
    const slack = {
      ...completeEnv(),
      LANE_SLACK_DELIVERY: "1",
      SLACK_CLIENT_ID: SENTINEL,
      SLACK_CLIENT_SECRET: SENTINEL,
      LANE_SLACK_TOKEN_KEY: SENTINEL,
    };
    for (const env of [email, slack])
      for (const cutoff of [undefined, "", "next Monday"]) {
        const warnings = checkServerEnv({
          env: { ...env, LANE_NOTIFICATIONS_CUTOFF: cutoff },
          vercelEnv: "preview",
        }).warnings;
        expect(warnings).toEqual([
          "LANE_NOTIFICATIONS_CUTOFF is not set to a time, such as 2027-01-04T09:00:00Z. Until it is, Lane sends no notification email and no Slack DM.",
        ]);
      }
    expect(
      checkServerEnv({ env: { ...email, LANE_NOTIFICATIONS_CUTOFF: CUTOFF }, vercelEnv: "preview" }).warnings,
    ).toEqual([]);
    // Both switched off: nothing leaves Lane, so there is nothing to warn about.
    expect(checkServerEnv({ env: completeEnv(), vercelEnv: "preview" }).warnings).toEqual([]);
  });

  it("warns, by name only, when billing is enforced without a way to pay (#214)", () => {
    const env = { ...completeEnv(), LANE_BILLING_ENFORCED: "1", STRIPE_SECRET_KEY: SENTINEL };
    const warnings = checkServerEnv({ env, vercelEnv: "preview" }).warnings;
    expect(warnings).toHaveLength(1);
    for (const name of [
      "STRIPE_WEBHOOK_SECRET",
      "STRIPE_PRICE_YEARLY",
      "STRIPE_PRICE_MONTHLY",
      "STRIPE_FOUNDING_COUPON",
    ])
      expect(warnings[0]).toContain(name);
    expect(warnings[0]).not.toContain("STRIPE_SECRET_KEY");
    expect(warnings.join(" ")).not.toContain(SENTINEL);
    const complete = {
      ...env,
      STRIPE_WEBHOOK_SECRET: SENTINEL,
      STRIPE_PRICE_YEARLY: SENTINEL,
      STRIPE_PRICE_MONTHLY: SENTINEL,
      STRIPE_FOUNDING_COUPON: SENTINEL,
    };
    expect(checkServerEnv({ env: complete, vercelEnv: "preview" }).warnings).toEqual([]);
  });

  it("warns, by name only, when Bug reports are switched on without the GitHub token (#637)", () => {
    const env = { ...completeEnv(), LANE_BUG_REPORTS: "1" };
    expect(checkServerEnv({ env, vercelEnv: "production" }).warnings).toEqual([
      "LANE_BUG_REPORTS is on but LANE_GITHUB_ISSUES_TOKEN is not set. Without it Bug reports stay off: no Report a bug row, and the server files nothing.",
    ]);
    expect(
      checkServerEnv({ env: { ...env, LANE_GITHUB_ISSUES_TOKEN: "  " }, vercelEnv: "preview" }).warnings,
    ).toHaveLength(1);
    expect(
      checkServerEnv({ env: { ...env, LANE_GITHUB_ISSUES_TOKEN: SENTINEL }, vercelEnv: "production" }).warnings,
    ).toEqual([]);
    // Off by default, a token alone warns about nothing.
    expect(
      checkServerEnv({ env: { ...completeEnv(), LANE_GITHUB_ISSUES_TOKEN: SENTINEL }, vercelEnv: "production" })
        .warnings,
    ).toEqual([]);
  });

  it("warns, by the missing name only, when one auth-email name is set without the other (#358)", () => {
    const onlyFrom = checkServerEnv({
      env: { ...withoutAuthEmail(), LANE_AUTH_EMAIL_FROM: SENTINEL },
      vercelEnv: "production",
    });
    expect(onlyFrom.ok).toBe(true);
    expect(onlyFrom.warnings).toHaveLength(1);
    expect(onlyFrom.warnings[0]).toContain("RESEND_API_KEY");
    expect(onlyFrom.warnings[0]).not.toContain("LANE_AUTH_EMAIL_FROM");

    const onlyKey = checkServerEnv({
      env: { ...withoutAuthEmail(), RESEND_API_KEY: SENTINEL },
      vercelEnv: "production",
    });
    expect(onlyKey.ok).toBe(true);
    expect(onlyKey.warnings).toHaveLength(1);
    expect(onlyKey.warnings[0]).toContain("LANE_AUTH_EMAIL_FROM");
    expect(onlyKey.warnings[0]).not.toContain("RESEND_API_KEY");
    expect([...onlyFrom.warnings, ...onlyKey.warnings].join(" ")).not.toContain(SENTINEL);

    // Both: nothing to say.
    expect(
      checkServerEnv({
        env: { ...completeEnv(), RESEND_API_KEY: SENTINEL, LANE_AUTH_EMAIL_FROM: SENTINEL },
        vercelEnv: "production",
      }),
    ).toEqual({ ok: true, missing: [], warnings: [] });
  });

  it("warns in production when neither auth-email name is set, and requires neither", () => {
    for (const blank of [
      { RESEND_API_KEY: undefined, LANE_AUTH_EMAIL_FROM: undefined },
      { RESEND_API_KEY: " ", LANE_AUTH_EMAIL_FROM: "" },
    ]) {
      const { ok, missing, warnings } = checkServerEnv({
        env: { ...completeEnv(), ...blank },
        vercelEnv: "production",
      });
      expect({ ok, missing }).toEqual({ ok: true, missing: [] });
      expect(warnings).toHaveLength(1);
      for (const name of ["RESEND_API_KEY", "LANE_AUTH_EMAIL_FROM"]) expect(warnings[0]).toContain(name);
    }
    // A preview or local server may run without email.
    expect(checkServerEnv({ env: withoutAuthEmail(), vercelEnv: "preview" }).warnings).toEqual([]);
  });

  // #398: with Clerk gone these sign people in, so the server needs them as it needed Clerk's keys.
  describe("the names Better Auth needs (#371, #377, #398)", () => {
    const PAIRED = [
      "BETTER_AUTH_URL",
      "GOOGLE_CLIENT_ID",
      "GOOGLE_CLIENT_SECRET",
      "TURNSTILE_SECRET_KEY",
      "NEXT_PUBLIC_TURNSTILE_SITE_KEY",
    ];

    it.each([undefined, "", "  "])("needs the secret: %j", (value) => {
      const env: Record<string, string | undefined> = { ...completeEnv(), BETTER_AUTH_SECRET: value };
      expect(checkServerEnv({ env, vercelEnv: "production" })).toEqual({
        ok: false,
        missing: ["BETTER_AUTH_SECRET"],
        warnings: [],
      });
      expect(() =>
        reportServerEnv({ env, nodeEnv: "production", vercelEnv: "production", log: { warn: vi.fn() } }),
      ).toThrow("BETTER_AUTH_SECRET");
    });

    it.each(PAIRED)("needs %s beside it, and says what its absence costs, by name only", (missing) => {
      const check = checkServerEnv({ env: { ...completeEnv(), [missing]: " " }, vercelEnv: "production" });
      expect(check.missing).toEqual([missing]);
      expect(check.ok).toBe(false);
      expect(check.warnings).toHaveLength(1);
      expect(check.warnings[0]).toContain(missing);
      for (const name of PAIRED.filter((name) => name !== missing)) expect(check.warnings[0]).not.toContain(name);
      expect(check.warnings[0]).not.toContain(SENTINEL);
    });

    it("names all of the paired ones when only the secret is set", () => {
      const env = completeEnv();
      for (const name of PAIRED) delete env[name];
      const check = checkServerEnv({ env, vercelEnv: "preview" });
      expect([...check.missing].sort()).toEqual([...PAIRED].sort());
      expect(check.warnings).toHaveLength(1);
      for (const name of PAIRED) expect(check.warnings[0]).toContain(name);
    });

    it("never stops local work: outside production it warns and starts", () => {
      const env = completeEnv();
      for (const name of ["BETTER_AUTH_SECRET", ...PAIRED]) delete env[name];
      const log = { warn: vi.fn() };
      expect(reportServerEnv({ env, nodeEnv: "development", log }).ok).toBe(false);
      for (const name of ["BETTER_AUTH_SECRET", ...PAIRED]) expect(log.warn.mock.calls[0][0]).toContain(name);
    });
  });

  it("reads VERCEL_ENV from the env when not given explicitly", () => {
    const env = completeEnv();
    env.VERCEL_ENV = "production";
    delete env.KV_REST_API_URL;

    expect(checkServerEnv({ env }).missing).toEqual(["KV_REST_API_URL"]);
  });
});

describe("assertServerEnv", () => {
  it("throws with the missing names and never a value", () => {
    const env = completeEnv();
    delete env.ANTHROPIC_API_KEY;

    let caught: unknown;
    try {
      assertServerEnv({ env, vercelEnv: "production" });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(MissingEnvError);
    const error = caught as MissingEnvError;
    expect(error.missing).toEqual(["ANTHROPIC_API_KEY"]);
    expect(error.message).toContain("ANTHROPIC_API_KEY");
    expect(error.message).not.toContain(SENTINEL);
  });

  it("returns the check when everything is present", () => {
    expect(assertServerEnv({ env: completeEnv(), vercelEnv: "production" }).ok).toBe(true);
  });
});

describe("reportServerEnv", () => {
  it("is strict when NODE_ENV is production", () => {
    const env = completeEnv();
    delete env.NEXT_PUBLIC_APP_URL;
    const log = { warn: vi.fn() };

    expect(() => reportServerEnv({ env, nodeEnv: "production", vercelEnv: "production", log })).toThrow(
      MissingEnvError,
    );
  });

  it("warns once with the names outside production and does not throw", () => {
    const env = completeEnv();
    delete env.SUPABASE_SECRET_KEY;
    delete env.KV_REST_API_URL;
    const log = { warn: vi.fn() };

    const check = reportServerEnv({ env, nodeEnv: "development", vercelEnv: undefined, log });

    expect(check.ok).toBe(false);
    expect(check.missing).toEqual(["SUPABASE_SECRET_KEY"]);
    expect(log.warn).toHaveBeenCalledTimes(1);
    expect(log.warn.mock.calls[0][0]).toContain("SUPABASE_SECRET_KEY");
  });

  it("stays quiet when everything is present", () => {
    const log = { warn: vi.fn() };
    reportServerEnv({ env: completeEnv(), nodeEnv: "development", vercelEnv: "production", log });
    expect(log.warn).not.toHaveBeenCalled();
  });

  it("never logs a value, only names", () => {
    const env = completeEnv();
    delete env.BETTER_AUTH_URL;
    delete env.TRIAGE_TOKEN_SECRET;
    const log = { warn: vi.fn() };

    reportServerEnv({ env, nodeEnv: "development", vercelEnv: "production", log });

    expect(log.warn).toHaveBeenCalled();
    for (const call of log.warn.mock.calls) {
      const line = call.map(String).join(" ");
      expect(line).not.toContain(SENTINEL);
    }
  });
});
