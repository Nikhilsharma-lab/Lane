/**
 * #372 (spec #369): email codes and password reset through `/api/auth/[...all]`, with Lane's three guards: no code
 * for an address without a Lane account, at most 3 codes per address in any 10 minutes, and a send that fails
 * answers Lane's couldn't-send code. Requests go to the route as the browser sends them, on a local lane_test
 * database, and only outbound HTTP is faked.
 */
import { createHash, randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { authErrorCopy } from "@/lib/auth-error-copy";
import { RESEND_EMAILS_URL } from "@/lib/messenger";
import {
  AuthBrowser,
  authRouteTestFile,
  codesMet,
  fakeOutbound,
  freshIp,
  signIn,
  signUp,
  signUpVerified,
  switchOnAuthRoute,
  type Outbound,
} from "@/test/auth-route-browser";
import { askForResetCode, askForSignInCode, from } from "./auth-codes-fixtures";

const { connection, person } = authRouteTestFile("auth-codes-sending.test", () => "Cody Codes");
/** Every error code these tests met, so the last test can check each one has Lane's words. */
const codes = codesMet();
const codeOf = codes.codeOf;

const profilesWith = async (email: string) =>
  (await connection`select count(*)::int as n from profiles where email = ${email}`)[0].n as number;

describe("email codes through the auth route", () => {
  let outbound: Outbound;
  beforeEach(() => {
    switchOnAuthRoute();
    outbound = fakeOutbound();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  describe("a code that couldn't be sent", () => {
    const timedOut = () =>
      Promise.reject(Object.assign(new Error("The operation timed out."), { name: "TimeoutError" }));
    const failures: [string, () => Response | Promise<Response>][] = [
      ["a Resend 4xx", () => new Response("{}", { status: 422 })],
      ["a Resend 5xx", () => new Response("{}", { status: 503 })],
      ["a thrown fetch", () => Promise.reject(new TypeError("fetch failed"))],
      ["a timeout", timedOut],
    ];
    const resendBodies = () =>
      outbound.callsTo(RESEND_EMAILS_URL).map((call) => JSON.parse(call.body) as { to: string[]; text: string });
    /** Every console.error line so far, for checking nothing that signs someone in was logged. */
    const errorLines = () => vi.mocked(console.error).mock.calls.map((args) => args.map(String).join(" "));
    /** The failed send was logged, and no line holds the address or the code Resend was given for it. */
    function expectLoggedWithoutAddressOrCode(email: string) {
      const code = resendBodies()
        .filter((body) => body.to.includes(email))
        .at(-1)!
        .text.match(/\b(\d{6})\b/)![1];
      expect(errorLines().some((line) => line.includes("[auth-email]"))).toBe(true);
      for (const line of errorLines()) {
        expect(line).not.toContain(email.split("@")[0]);
        expect(line).not.toContain(code);
      }
    }

    for (const [label, answer] of failures)
      it(`answers CODE_NOT_SENT on ${label}, and logs neither the address nor the code`, async () => {
        const cody = person("not-sent");
        await signUpVerified(outbound, cody);
        outbound.resend = answer;
        const asked = await askForSignInCode(new AuthBrowser(), cody.email);
        expect([asked.status, codeOf(asked)]).toEqual([502, "CODE_NOT_SENT"]);
        expectLoggedWithoutAddressOrCode(cody.email);
      });

    it("answers SIGN_UP_CODE_NOT_SENT for a sign-up whose verification code didn't go, keeping the new account, and logs neither the address nor the code", async () => {
      const cody = person("sign-up-not-sent");
      outbound.resend = () => new Response("{}", { status: 503 });
      const answer = await signUp(cody);
      expect([answer.status, codeOf(answer)]).toEqual([502, "SIGN_UP_CODE_NOT_SENT"]);
      // An unverified account can't sign in by password, so it isn't offered.
      expect(authErrorCopy(codeOf(answer))).toBe("We couldn’t send the code right now. Try again in a few minutes.");
      expect(await profilesWith(cody.email)).toBe(1);
      expectLoggedWithoutAddressOrCode(cody.email);

      // So does asking for the verification code again.
      const again = await from(new AuthBrowser()).post("/email-otp/send-verification-otp", {
        email: cody.email,
        type: "email-verification",
      });
      expect([again.status, codeOf(again)]).toEqual([502, "SIGN_UP_CODE_NOT_SENT"]);
    });

    it("answers CODE_NOT_SENT for a reset code that didn't go, and logs neither the address nor the code", async () => {
      const cody = person("reset-not-sent");
      await signUpVerified(outbound, cody);
      outbound.resend = () => Promise.reject(new TypeError("fetch failed"));
      const answer = await askForResetCode(new AuthBrowser(), cody.email);
      expect([answer.status, codeOf(answer)]).toEqual([502, "CODE_NOT_SENT"]);
      expectLoggedWithoutAddressOrCode(cody.email);
    });

    it("gives two requests in flight together their own answers, one failing and one sending", async () => {
      const [failing, sending] = [person("concurrent-fails"), person("concurrent-sends")];
      for (const who of [failing, sending]) await signUpVerified(outbound, who);
      // Neither send is answered until both have reached Resend, so the two requests overlap.
      let arrived = 0;
      let bothArrived!: () => void;
      const together = new Promise<void>((resolve) => (bothArrived = resolve));
      outbound.resend = async (call) => {
        if (++arrived === 2) bothArrived();
        await together;
        const to = (JSON.parse(call.body) as { to: string[] }).to;
        return to.includes(failing.email)
          ? new Response("{}", { status: 503 })
          : Response.json({ id: `email_${randomUUID()}` });
      };
      const [failed, sent] = await Promise.all([
        askForSignInCode(new AuthBrowser(), failing.email),
        askForSignInCode(new AuthBrowser(), sending.email),
      ]);
      expect([failed.status, codeOf(failed)]).toEqual([502, "CODE_NOT_SENT"]);
      expect([sent.status, sent.body]).toEqual([200, { success: true }]);
    });
  });

  describe("at most 3 codes per address in any 10 minutes", () => {
    const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");
    const counterRows = (email: string) =>
      connection`select key, last_request from rate_limit where key like ${`lane-codes:${sha256(email.toLowerCase())}%`}`;
    const ageCounter = (email: string, seconds: number) =>
      connection`update rate_limit set last_request = last_request - ${seconds * 1000} where key like ${`lane-codes:${sha256(email.toLowerCase())}%`}`;

    /** Signs up (the verification code is the first of the address's codes), then asks for 2 more. */
    async function threeCodesSent(cody: ReturnType<typeof person>) {
      const browser = await signUpVerified(outbound, cody);
      expect(
        (
          await from(browser).post("/email-otp/send-verification-otp", {
            email: cody.email,
            type: "email-verification",
          })
        ).status,
      ).toBe(200);
      expect((await askForSignInCode(browser, cody.email)).status).toBe(200);
      expect(outbound.emailsTo(cody.email)).toHaveLength(3);
      return browser;
    }

    it("refuses a fourth code with TOO_MANY_CODES, across IPs and across verification, sign-in and reset codes", async () => {
      const cody = person("limit");
      const browser = await threeCodesSent(cody);
      const fourth = await askForResetCode(browser, cody.email);
      expect([fourth.status, codeOf(fourth)]).toEqual([429, "TOO_MANY_CODES"]);
      const fifth = await askForSignInCode(new AuthBrowser(), cody.email.toUpperCase());
      expect([fifth.status, codeOf(fifth)]).toEqual([429, "TOO_MANY_CODES"]);
      expect(outbound.emailsTo(cody.email)).toHaveLength(3);

      const other = person("limit-other");
      await signUpVerified(outbound, other);
      expect((await askForSignInCode(new AuthBrowser(), other.email)).status).toBe(200);
    });

    it("refuses a sign-up past the limit before the account is made: no profile, and nothing sent", async () => {
      const cody = person("limit-sign-up");
      await threeCodesSent(cody);
      // The address's account goes, but its 3 codes still count.
      await connection`delete from profiles where email = ${cody.email}`;
      const again = await signUp(cody, from(new AuthBrowser()));
      expect([again.status, codeOf(again)]).toEqual([429, "TOO_MANY_CODES"]);
      expect(await profilesWith(cody.email)).toBe(0);
      expect(outbound.emailsTo(cody.email)).toHaveLength(3);
    });

    it("keeps the counter under a hash of the address, never the address", async () => {
      const cody = person("limit-key");
      await threeCodesSent(cody);
      const keys = (await connection`select key from rate_limit`).map((row) => row.key as string);
      expect(keys.filter((key) => key.toLowerCase().includes(cody.email.split("@")[0]))).toEqual([]);
      expect(await counterRows(cody.email)).toHaveLength(3);
    });

    it("still counts codes up to 10 minutes old when Better Auth clears its own expired counters", async () => {
      const cody = person("limit-prune");
      const browser = await threeCodesSent(cody);
      await ageCounter(cody.email, 9 * 60);
      // An IP counter past its window makes Better Auth delete every counter older than its longest window.
      const ip = freshIp();
      await connection`insert into rate_limit (id, key, count, last_request) values (${randomUUID()}, ${`${ip}|/sign-in/email`}, 3, ${Date.now() - 11_000})`;
      browser.ip = ip;
      await signIn(browser, cody);
      expect(
        await connection`select 1 from rate_limit where key = ${`${ip}|/sign-in/email`} and count = 1`,
      ).toHaveLength(1);

      const fourth = await askForSignInCode(browser, cody.email);
      expect([fourth.status, codeOf(fourth)]).toEqual([429, "TOO_MANY_CODES"]);
    });

    it("sends again once the oldest code is more than 10 minutes old", async () => {
      const cody = person("limit-window");
      const browser = await threeCodesSent(cody);
      await connection`update rate_limit set last_request = last_request - ${10 * 60 * 1000 + 1000}
        where key = (select key from rate_limit where key like ${`lane-codes:${sha256(cody.email)}%`} order by last_request limit 1)`;
      expect((await askForSignInCode(browser, cody.email)).status).toBe(200);
      const next = await askForSignInCode(browser, cody.email);
      expect([next.status, codeOf(next)]).toEqual([429, "TOO_MANY_CODES"]);
    });

    it("doesn't count a request refused before the limit: no account yet, or no Turnstile token", async () => {
      const cody = person("limit-uncounted");
      const browser = new AuthBrowser();
      for (let ask = 0; ask < 3; ask++) expect(codeOf(await askForSignInCode(browser, cody.email))).toBe("NO_ACCOUNT");
      await signUpVerified(outbound, cody);
      browser.turnstile = false;
      for (let ask = 0; ask < 3; ask++)
        expect(codeOf(await askForSignInCode(browser, cody.email))).toBe("MISSING_RESPONSE");
      browser.turnstile = true;
      for (let ask = 0; ask < 2; ask++) expect((await askForSignInCode(browser, cody.email)).status).toBe(200);
      expect(codeOf(await askForSignInCode(browser, cody.email))).toBe("TOO_MANY_CODES");
    });
  });

  // Runs last: vitest runs a file's tests in order.
  it("has Lane's own words for every error code these tests met, none of them the generic line", () => {
    expect(codes.met.size).toBeGreaterThanOrEqual(5);
    expect(codes.withoutLaneWords()).toEqual([]);
  });
});
