import { type AuthBrowser, freshIp } from "@/test/auth-route-browser";

/** Each call from a new IP, so Better Auth's own per-IP limits (3 a minute on these paths) stay out of the way. */
export const from = (browser: AuthBrowser) => {
  browser.ip = freshIp();
  return browser;
};
export const askForSignInCode = (browser: AuthBrowser, email: string) =>
  from(browser).post("/email-otp/send-verification-otp", { email, type: "sign-in" });
export const askForResetCode = (browser: AuthBrowser, email: string) =>
  from(browser).post("/email-otp/request-password-reset", { email });
