/**
 * #540: the Better Auth endpoints Lane's server (auth-server.ts) names: the ones its checks and switches act on, the
 * ones a browser can't reach, and the ones Turnstile and Have I Been Pwned guard. Moved from auth-server.ts as written.
 */
import "server-only";

/** The Better Auth endpoints Lane's own checks and switches name. */
export const PATHS = {
  signUp: "/sign-up/email",
  sendCode: "/email-otp/send-verification-otp",
  requestReset: "/email-otp/request-password-reset",
  resetPassword: "/email-otp/reset-password",
  invite: "/organization/invite-member",
  changeRole: "/organization/update-member-role",
  removeMember: "/organization/remove-member",
} as const;

/**
 * Better Auth's routes a browser can't reach (Nikhil on #349, 2026-11-25): all but the ones Lane's browser auth client
 * calls. Lane's door (`askAuthServer`) still makes the calls it needs, behind the Server Actions' guards. The route's
 * auth-routes.test.ts reads Better Auth's own table, so one an upgrade adds is turned off here or listed there.
 */
export const DISABLED_PATHS = [
  // Workspaces, people and invitations, but for accepting and declining an invitation.
  "/organization/create",
  "/organization/update",
  "/organization/delete",
  "/organization/set-active",
  "/organization/check-slug",
  "/organization/has-permission",
  "/organization/list",
  "/organization/get-organization",
  "/organization/get-full-organization",
  "/organization/list-members",
  "/organization/get-active-member",
  "/organization/get-active-member-role",
  "/organization/update-member-role",
  "/organization/remove-member",
  "/organization/leave",
  "/organization/invite-member",
  "/organization/cancel-invitation",
  "/organization/get-invitation",
  "/organization/list-invitations",
  "/organization/list-user-invitations",
  // Sessions and Google's tokens.
  "/list-sessions",
  "/revoke-session",
  "/revoke-sessions",
  "/revoke-other-sessions",
  "/update-session",
  "/get-access-token",
  "/refresh-token",
  "/account-info",
  // Checks of a password or a code apart from what uses it, and a health check.
  "/verify-password",
  "/email-otp/check-verification-otp",
  "/ok",
  // Each would send a code or set a password without Lane's checks, or belongs to a flow that is off (link-based
  // verification and reset, email change, account deletion).
  "/send-verification-email",
  "/verify-email",
  "/request-password-reset",
  "/reset-password",
  "/forget-password/email-otp",
  "/change-email",
  "/delete-user",
  "/delete-user/callback",
  "/email-otp/request-email-change",
  "/email-otp/change-email",
];

/** Turnstile guards account creation and everything that spends one of Lane's daily emails (#344 Q1). */
export const TURNSTILE_PATHS: readonly string[] = [
  PATHS.signUp,
  PATHS.sendCode,
  PATHS.requestReset,
  PATHS.resetPassword,
];

/** The endpoints a browser asks for a code on. Sign-up's verification code is sent from inside `/sign-up/email`. */
export const CODE_REQUEST_PATHS: readonly string[] = [PATHS.sendCode, PATHS.requestReset];

/** The endpoints that give someone a workspace role. */
export const ROLE_PATHS: readonly string[] = [PATHS.invite, PATHS.changeRole];

/**
 * Where Have I Been Pwned's plugin checks a new password: its own default paths, which the option replaces, and
 * setting a first password (Nikhil, 2026-11-24, #394). That call is server-only and has no path, and Better Auth's
 * endpoints without one run as "virtual:"; of those, only it sets a password.
 */
export const CHECKED_PASSWORD_PATHS = [
  "/sign-up/email",
  "/change-password",
  "/reset-password",
  "/email-otp/reset-password",
  "/phone-number/reset-password",
  "/admin/create-user",
  "/admin/set-user-password",
  "virtual:",
];
