/**
 * #372 (spec #369): email codes and password reset through `/api/auth/[...all]`, with Lane's three guards: no code
 * for an address without a Lane account, at most 3 codes per address in any 10 minutes, and a send that fails
 * answers Lane's couldn't-send code. Requests go to the route as the browser sends them, on a local lane_test
 * database, and only outbound HTTP is faked.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CODE_LIFETIME_SECONDS } from "@/lib/auth-code-rules";
import {
  AuthBrowser,
  TURNSTILE_SITEVERIFY_URL,
  authRouteTestFile,
  codesMet,
  fakeOutbound,
  signIn,
  signUpVerified,
  switchOnAuthRoute,
  type Outbound,
} from "@/test/auth-route-browser";
import { askForResetCode, askForSignInCode, from } from "./auth-codes-fixtures";

const { connection, person } = authRouteTestFile("auth-codes-signing-in.test", () => "Cody Codes");
/** Every error code these tests met, so the last test can check each one has Lane's words. */
const codes = codesMet();
const codeOf = codes.codeOf;

const profilesWith = async (email: string) =>
  (await connection`select count(*)::int as n from profiles where email = ${email}`)[0].n as number;

const signInWithCode = (browser: AuthBrowser, email: string, otp: string) =>
  from(browser).post("/sign-in/email-otp", { email, otp });

describe("email codes through the auth route", () => {
  let outbound: Outbound;
  beforeEach(() => {
    switchOnAuthRoute();
    outbound = fakeOutbound();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  describe("sign-in by code", () => {
    it("signs an existing, verified person in once, and refuses the same code again", async () => {
      const cody = person("sign-in-once");
      await signUpVerified(outbound, cody);
      const browser = new AuthBrowser();
      const asked = await askForSignInCode(browser, cody.email);
      expect([asked.status, asked.body]).toEqual([200, { success: true }]);
      const email = outbound.emailsTo(cody.email).at(-1)!;
      expect(email.subject).toBe("Your Lane sign-in code");

      const code = outbound.codeFor(cody.email);
      const signedIn = await signInWithCode(browser, cody.email, code);
      expect(signedIn.status).toBe(200);
      expect((await browser.get("/get-session")).body).toMatchObject({ user: { email: cody.email } });

      const again = await signInWithCode(new AuthBrowser(), cody.email, code);
      expect([again.status, codeOf(again)]).toEqual([400, "INVALID_OTP"]);
    });

    it("keeps only a hash of the emailed code, which still signs in", async () => {
      const cody = person("hashed");
      await signUpVerified(outbound, cody);
      const browser = new AuthBrowser();
      await askForSignInCode(browser, cody.email);
      const code = outbound.codeFor(cody.email);
      const [row] = await connection`select value from verification where identifier = ${`sign-in-otp-${cody.email}`}`;
      expect(row.value).not.toContain(code);
      expect((await signInWithCode(browser, cody.email, code)).status).toBe(200);
    });

    it("burns a code after 3 wrong attempts, so the right one is refused afterwards", async () => {
      const cody = person("burnt");
      await signUpVerified(outbound, cody);
      const browser = new AuthBrowser();
      await askForSignInCode(browser, cody.email);
      const code = outbound.codeFor(cody.email);
      const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, "0");
      for (let attempt = 0; attempt < 3; attempt++) {
        const answer = await signInWithCode(browser, cody.email, wrong);
        expect([answer.status, codeOf(answer)]).toEqual([400, "INVALID_OTP"]);
      }
      const right = await signInWithCode(browser, cody.email, code);
      expect([right.status, codeOf(right)]).toEqual([403, "TOO_MANY_ATTEMPTS"]);
      expect(browser.cookies.size).toBe(0);
    });

    // #377: the lifetime lives in a browser-safe module the code step reads too.
    it("keeps a code for the 5 minutes its email and the code step say", async () => {
      const cody = person("lifetime");
      await signUpVerified(outbound, cody);
      await askForSignInCode(new AuthBrowser(), cody.email);
      const [{ seconds }] =
        await connection`select extract(epoch from expires_at - now())::float as seconds from verification where identifier = ${`sign-in-otp-${cody.email}`}`;
      expect(seconds).toBeGreaterThan(5 * 60 - 30);
      expect(seconds).toBeLessThanOrEqual(5 * 60);
      expect(CODE_LIFETIME_SECONDS).toBe(5 * 60);
      expect(outbound.emailsTo(cody.email).at(-1)!.text).toContain("5 minutes");
    });

    it("refuses an expired code", async () => {
      const cody = person("expired");
      await signUpVerified(outbound, cody);
      const browser = new AuthBrowser();
      await askForSignInCode(browser, cody.email);
      await connection`update verification set expires_at = now() - interval '1 second' where identifier = ${`sign-in-otp-${cody.email}`}`;
      const answer = await signInWithCode(browser, cody.email, outbound.codeFor(cody.email));
      expect([answer.status, codeOf(answer)]).toEqual([400, "OTP_EXPIRED"]);
    });

    it("never creates an account, even when someone submits a code for an address with no profile", async () => {
      const nobody = person("no-account");
      const answer = await signInWithCode(new AuthBrowser(), nobody.email, "123456");
      expect([answer.status, codeOf(answer)]).toEqual([400, "INVALID_OTP"]);
      expect(await profilesWith(nobody.email)).toBe(0);
    });
  });

  describe("an address with no Lane account", () => {
    it("gets NO_ACCOUNT for a sign-in code and for a reset code, nothing reaches Resend, and no profile is made", async () => {
      const nobody = person("unknown");
      const browser = new AuthBrowser();
      for (const answer of [
        await askForSignInCode(browser, nobody.email),
        await askForResetCode(browser, nobody.email.toUpperCase()),
      ])
        expect([answer.status, codeOf(answer)]).toEqual([400, "NO_ACCOUNT"]);
      expect(outbound.emails()).toEqual([]);
      expect(await profilesWith(nobody.email)).toBe(0);
    });
  });

  describe("password reset by code", () => {
    const resetWith = (browser: AuthBrowser, email: string, otp: string, password: string) =>
      from(browser).post("/email-otp/reset-password", { email, otp, password });
    const sessionsOf = async (email: string) =>
      (
        await connection`select count(*)::int as n from session s join profiles p on p.id = s.user_id where p.email = ${email}`
      )[0].n as number;

    it("sets a new password that then signs in, and signs the person out everywhere else", async () => {
      const cody = person("reset");
      const laptop = await signUpVerified(outbound, cody);
      expect((await signIn(laptop, cody)).status).toBe(200);
      const phone = new AuthBrowser();
      expect((await signIn(phone, cody)).status).toBe(200);
      expect(await sessionsOf(cody.email)).toBe(2);

      const browser = new AuthBrowser();
      expect((await askForResetCode(browser, cody.email)).status).toBe(200);
      expect(outbound.emailsTo(cody.email).at(-1)!.subject).toBe("Your Lane password reset code");
      const newPassword = "a-brand-new-lane-password";
      const reset = await resetWith(browser, cody.email, outbound.codeFor(cody.email), newPassword);
      expect(reset.status).toBe(200);

      expect(await sessionsOf(cody.email)).toBe(0);
      for (const device of [laptop, phone]) expect((await device.get("/get-session")).body).toBeNull();
      const old = await signIn(from(new AuthBrowser()), cody);
      expect([old.status, codeOf(old)]).toEqual([401, "INVALID_EMAIL_OR_PASSWORD"]);
      expect((await signIn(new AuthBrowser(), { ...cody, password: newPassword })).status).toBe(200);
    });

    it("refuses a breached and a 7-character new password, as at sign-up, and keeps the old one", async () => {
      const cody = person("reset-refused");
      await signUpVerified(outbound, cody);
      const browser = new AuthBrowser();
      await askForResetCode(browser, cody.email);
      const code = outbound.codeFor(cody.email);
      const short = await resetWith(browser, cody.email, code, "seven77");
      expect([short.status, codeOf(short)]).toEqual([400, "PASSWORD_TOO_SHORT"]);
      outbound.breached.add("a-breached-lane-password");
      const breached = await resetWith(browser, cody.email, code, "a-breached-lane-password");
      expect([breached.status, codeOf(breached)]).toEqual([400, "PASSWORD_COMPROMISED"]);
      expect((await signIn(new AuthBrowser(), cody)).status).toBe(200);
    });

    it("refuses the reset with PASSWORD_CHECK_UNAVAILABLE while Have I Been Pwned can't be reached, keeping the old password and the code", async () => {
      const cody = person("reset-hibp-down");
      await signUpVerified(outbound, cody);
      const browser = new AuthBrowser();
      await askForResetCode(browser, cody.email);
      const code = outbound.codeFor(cody.email);
      outbound.hibp = () => new Response("", { status: 503 });
      const down = await resetWith(browser, cody.email, code, "a-brand-new-lane-password");
      outbound.hibp = () => Promise.reject(new TypeError("fetch failed"));
      const unreachable = await resetWith(browser, cody.email, code, "a-brand-new-lane-password");
      outbound.hibp = () => new Promise<Response>(() => {});
      const started = Date.now();
      const hung = await resetWith(browser, cody.email, code, "a-brand-new-lane-password");
      expect(Date.now() - started).toBeLessThan(5_000);
      for (const answer of [down, unreachable, hung])
        expect([answer.status, codeOf(answer)]).toEqual([503, "PASSWORD_CHECK_UNAVAILABLE"]);
      expect((await signIn(new AuthBrowser(), cody)).status).toBe(200);

      outbound.hibp = undefined;
      expect((await resetWith(browser, cody.email, code, "a-brand-new-lane-password")).status).toBe(200);
    });
  });

  describe("the endpoints Lane switches off", () => {
    it("answers each as missing, sends nothing and changes nothing, even signed in", async () => {
      const cody = person("switched-off");
      const browser = await signUpVerified(outbound, cody);
      expect((await signIn(browser, cody)).status).toBe(200);
      const sent = outbound.emails().length;
      const newEmail = person("switched-off-new").email;
      const answers = {
        "/send-verification-email": await from(browser).post("/send-verification-email", { email: cody.email }),
        "/verify-email": await from(browser).get("/verify-email?token=lane-test-token"),
        "/request-password-reset": await from(browser).post("/request-password-reset", {
          email: cody.email,
          redirectTo: "/reset",
        }),
        "/reset-password": await from(browser).post("/reset-password", {
          newPassword: "a-brand-new-lane-password",
          token: "lane-test-token",
        }),
        "/forget-password/email-otp": await from(browser).post("/forget-password/email-otp", { email: cody.email }),
        "/change-email": await from(browser).post("/change-email", { newEmail }),
        "/delete-user": await from(browser).post("/delete-user", {}),
        "/email-otp/request-email-change": await from(browser).post("/email-otp/request-email-change", { newEmail }),
        "/email-otp/change-email": await from(browser).post("/email-otp/change-email", { newEmail, otp: "123456" }),
      };
      for (const [path, answer] of Object.entries(answers)) expect([path, answer.status]).toEqual([path, 404]);
      expect(outbound.emails()).toHaveLength(sent);
      expect(await profilesWith(cody.email)).toBe(1);
      expect((await signIn(new AuthBrowser(), cody)).status).toBe(200);
    });
  });

  describe("Turnstile", () => {
    it("is required on every code send and on the reset submission", async () => {
      const cody = person("turnstile");
      await signUpVerified(outbound, cody);
      const browser = new AuthBrowser(undefined, false);
      const answers = [
        ...(await Promise.all(
          (["email-verification", "sign-in", "forget-password"] as const).map((type) =>
            from(browser).post("/email-otp/send-verification-otp", { email: cody.email, type }),
          ),
        )),
        await askForResetCode(browser, cody.email),
        await from(browser).post("/email-otp/reset-password", {
          email: cody.email,
          otp: "123456",
          password: "a-brand-new-lane-password",
        }),
      ];
      for (const answer of answers) expect([answer.status, codeOf(answer)]).toEqual([400, "MISSING_RESPONSE"]);
      expect(outbound.emailsTo(cody.email)).toHaveLength(1);
    });

    it("isn't asked for when signing in with a code", async () => {
      const cody = person("turnstile-sign-in");
      await signUpVerified(outbound, cody);
      const browser = new AuthBrowser();
      await askForSignInCode(browser, cody.email);
      browser.turnstile = false;
      const turnstileChecks = outbound.callsTo(TURNSTILE_SITEVERIFY_URL).length;
      expect((await signInWithCode(browser, cody.email, outbound.codeFor(cody.email))).status).toBe(200);
      expect(outbound.callsTo(TURNSTILE_SITEVERIFY_URL)).toHaveLength(turnstileChecks);
    });
  });

  // Runs last: vitest runs a file's tests in order.
  it("has Lane's own words for every error code these tests met, none of them the generic line", () => {
    expect(codes.met.size).toBeGreaterThanOrEqual(9);
    expect(codes.withoutLaneWords()).toEqual([]);
  });
});
