/**
 * #540: Lane's checks around Better Auth's endpoints, for Lane's server (auth-server.ts): before an endpoint runs,
 * after it, and around a new password's hash. Moved from auth-server.ts as written.
 */
import "server-only";
import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthMiddleware, getSessionFromCtx, isAPIError } from "better-auth/api";
import { and, eq } from "drizzle-orm";
import { db, member } from "@/db";
import { AUTH_ERROR_COPY, authErrorCode } from "./auth-error-copy";
import { countCodeSend, mayGetCode, normalEmail } from "./auth-server-code-limit";
import { isCodeType, NOT_SENT_STATUS, requestEmails } from "./auth-server-emails";
import { CODE_REQUEST_PATHS, PATHS, ROLE_PATHS } from "./auth-server-paths";
import { refuseRoleNotInLane } from "./auth-server-roles";
import { isWorkspacePermission, managesWorkspace } from "./role-rules";

const tooManyCodes = () =>
  APIError.from(NOT_SENT_STATUS.TOO_MANY_CODES, { code: "TOO_MANY_CODES", message: AUTH_ERROR_COPY.TOO_MANY_CODES });

/**
 * Lane's checks before Better Auth's own endpoint runs, after Turnstile and Better Auth's IP limit. Better Auth
 * alone answers success and sends nothing in both cases, leaving the person waiting for a code.
 * - Sign-up: an address that already has a Lane account is told so (#369 story 7). Then the address's code limit,
 *   so a sign-up that couldn't be sent its code gets TOO_MANY_CODES before the account is made. It isn't counted
 *   here: Better Auth may still refuse the password, and the code is counted when it's sent.
 * - A code request: an address with no Lane account gets NO_ACCOUNT and nothing is sent (#333 Q16). Then the
 *   address's code limit: a fourth code in 10 minutes gets TOO_MANY_CODES. Both run before Better Auth makes the
 *   code, so a refused request leaves the last code sent still working, and only a request that reaches the limit
 *   is counted.
 * - An invitation or a role change: the role allow-list. It runs here, before Better Auth's own checks, because
 *   Better Auth refuses an empty or unknown role itself, with its own code, before its organization hooks run.
 *   So it also runs before the permission check: anyone sending a role Lane doesn't have gets ROLE_NOT_IN_LANE.
 */
export const beforeEndpoint = createAuthMiddleware(async (ctx) => {
  if (ROLE_PATHS.includes(ctx.path)) return refuseRoleNotInLane(ctx.body?.role);
  if (ctx.path !== PATHS.signUp && !CODE_REQUEST_PATHS.includes(ctx.path)) return;
  // Better Auth refuses any other code type itself; email change is off.
  if (ctx.path === PATHS.sendCode && !isCodeType(ctx.body?.type)) return;
  const email = typeof ctx.body?.email === "string" ? normalEmail(ctx.body.email) : "";
  const hasAccount = Boolean(email && (await ctx.context.internalAdapter.findUserByEmail(email)));
  if (ctx.path === PATHS.signUp) {
    if (hasAccount)
      throw APIError.from("UNPROCESSABLE_ENTITY", {
        code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL",
        message: AUTH_ERROR_COPY.USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL,
      });
    if (email && !(await mayGetCode(email))) throw tooManyCodes();
    return;
  }
  if (!hasAccount) throw APIError.from("BAD_REQUEST", { code: "NO_ACCOUNT", message: AUTH_ERROR_COPY.NO_ACCOUNT });
  if (!(await countCodeSend(email))) throw tooManyCodes();
  const store = requestEmails.getStore();
  if (store) store.codeCounted = true;
});

/**
 * How long a new password's check may take before Lane gives up on it. Have I Been Pwned's range API is served
 * from Cloudflare's cache and usually answers in well under a second; 3 seconds leaves room for a slow answer while
 * someone waits on sign-up, reset or a password change, and is a third of the 10 seconds Turnstile's check gets.
 */
const PASSWORD_CHECK_TIMEOUT_MS = 3_000;

/**
 * Have I Been Pwned's plugin checks a new password inside Better Auth's password hash, on sign-up, reset, password
 * change and a first password. When its range API can't be reached it fails closed (the password is refused, nothing is
 * written, an emailed code isn't used up), but with a 500 that has no code, and a range API that never answers
 * holds the request open: its fetch has no timeout and takes no signal. This plugin runs after it, around the
 * same hash. It gives that failure Lane's code, and gives up on a check that takes longer than the timeout with the
 * same code, failing closed the same way. The abandoned fetch is left to settle on its own; its answer is never
 * used. Every other answer of the check, PASSWORD_COMPROMISED included, passes through as it is.
 */
/** The code of an error Better Auth threw or an endpoint returned, read as the copy reads its answers. */
export const errorCode = (returned: unknown) => (isAPIError(returned) ? authErrorCode(returned.body) : undefined);

const passwordCheckUnavailable = () =>
  APIError.from("SERVICE_UNAVAILABLE", {
    code: "PASSWORD_CHECK_UNAVAILABLE",
    message: AUTH_ERROR_COPY.PASSWORD_CHECK_UNAVAILABLE,
  });
export const lanePasswordCheck = {
  id: "lane-password-check",
  init(ctx) {
    const checkedHash = ctx.password.hash;
    async function hash(password: string): Promise<string> {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(passwordCheckUnavailable()), PASSWORD_CHECK_TIMEOUT_MS);
      });
      try {
        return await Promise.race([checkedHash(password), deadline]);
      } catch (error) {
        if (isAPIError(error) && error.statusCode === 500 && !errorCode(error)) throw passwordCheckUnavailable();
        throw error;
      } finally {
        clearTimeout(timer);
      }
    }
    return { context: { password: { ...ctx.password, hash } } };
  },
} satisfies BetterAuthPlugin;

/** Whether this person's member row in the workspace is an Admin's. */
async function isAdminOf(userId: string, workspaceId: string): Promise<boolean> {
  const [row] = await db
    .select({ role: member.role })
    .from(member)
    .where(and(eq(member.organizationId, workspaceId), eq(member.userId, userId)));
  return Boolean(row && isWorkspacePermission(row.role) && managesWorkspace(row.role));
}

/**
 * After Better Auth's endpoint.
 * - Removing someone: Better Auth checks whether the person being removed is an Admin before it checks whether the
 *   remover may remove anyone, so a Member, Guest or Viewer who tries to remove an Admin is told the Admin is the
 *   only one, even when there are others. Only that answer is looked at again: a remover who isn't an Admin of the
 *   workspace gets the not-allowed answer Better Auth gives them for anyone else. An Admin keeps the only-Admin one.
 * - A request whose email didn't go answers Lane's code for why, in place of Better Auth's success.
 */
export const afterEndpoint = createAuthMiddleware(async (ctx) => {
  if (
    ctx.path === PATHS.removeMember &&
    errorCode(ctx.context.returned) === "YOU_CANNOT_LEAVE_THE_ORGANIZATION_AS_THE_ONLY_OWNER"
  ) {
    const signedIn = await getSessionFromCtx(ctx);
    const workspaceId =
      (typeof ctx.body?.organizationId === "string" && ctx.body.organizationId) ||
      signedIn?.session.activeOrganizationId;
    if (!signedIn || !workspaceId || (await isAdminOf(signedIn.user.id, workspaceId))) return;
    // Better Auth answers with the status of the error this replaces, 400, whatever this one says.
    throw APIError.from("BAD_REQUEST", {
      code: "YOU_ARE_NOT_ALLOWED_TO_DELETE_THIS_MEMBER",
      message: AUTH_ERROR_COPY.YOU_ARE_NOT_ALLOWED_TO_DELETE_THIS_MEMBER,
    });
  }
  const notSent = requestEmails.getStore()?.notSent;
  if (!notSent || isAPIError(ctx.context.returned)) return;
  throw APIError.from(NOT_SENT_STATUS[notSent], { code: notSent, message: AUTH_ERROR_COPY[notSent] });
});
