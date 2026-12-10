/**
 * #371 (spec #369): Lane's one Better Auth server. `/api/auth/[...all]` uses it, and Lane's Server Actions through
 * its one door (`askAuthServer`, #389), only once BETTER_AUTH_SECRET is set, as it is on staging and production since
 * increment 6 (production since 2026-12-04). Lint keeps every other file from importing this module or Better Auth's
 * server entry points.
 *
 * The instance is built the first time it's asked for, so importing this module opens no connection and needs no
 * secret. Its settings are the ones #333 and #344 settled; the comments name where each came from.
 *
 * #540: its parts sit beside it as src/lib/auth-server-*.ts, fenced as it is: the endpoints it names (paths), its
 * roles, its emails, its code limit and its checks around Better Auth's endpoints.
 */
import "server-only";
import { createHash } from "node:crypto";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { isAPIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { captcha, emailOTP, haveIBeenPwned, organization } from "better-auth/plugins";
import { headers } from "next/headers";
import { account, db, invitation, member, organizations, profiles, rateLimit, session, verification } from "@/db";
import type { DoorAnswer } from "./auth-answer";
import { CODE_LIFETIME_MINUTES, CODE_LIFETIME_SECONDS } from "./auth-code-rules";
import { AUTH_ERROR_COPY, authErrorCode } from "./auth-error-copy";
import { afterEndpoint, beforeEndpoint, errorCode, lanePasswordCheck } from "./auth-server-checks";
import { CODE_LIMIT, CODE_WINDOW_SECONDS, countCodeSend } from "./auth-server-code-limit";
import { CODE_KINDS, isCodeType, noteNotSent, requestEmails, sendForRequest } from "./auth-server-emails";
import { CHECKED_PASSWORD_PATHS, DISABLED_PATHS, TURNSTILE_PATHS } from "./auth-server-paths";
import { ac, refuseRoleNotInLane, roles } from "./auth-server-roles";
import { isWorkspacePermission } from "./role-rules";
import { betterAuthServer, type BetterAuthServer } from "./feature-switches";

type Config = Extract<BetterAuthServer, { on: true }>;

const DAY = 24 * 60 * 60;

/**
 * Lane keeps no picture or free-form data on a workspace (#344 Q3), on create or update. An undefined metadata is
 * left out of the write: Better Auth would store a null as the text "null".
 */
const withoutPictureOrData = async <Workspace extends object>({ organization }: { organization: Workspace }) => ({
  data: { ...organization, logo: null, metadata: undefined },
});

function build(config: Config) {
  return betterAuth({
    secret: config.secret,
    baseURL: config.baseURL,
    telemetry: { enabled: false },
    disabledPaths: DISABLED_PATHS,
    hooks: { before: beforeEndpoint, after: afterEndpoint },
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: { profiles, organizations, session, account, verification, member, invitation, rateLimit },
    }),
    user: {
      modelName: "profiles",
      fields: { name: "fullName" },
      // The profile label (GLOSSARY.md). The browser can't set it; it's changed in Settings → Profile.
      additionalFields: { role: { type: "string", input: false, required: false, defaultValue: "designer" } },
    },
    // Lane keeps no picture of anyone (#344 Q3, #345 Q5): every write that carries one, Google's included, blanks it.
    databaseHooks: {
      user: {
        create: { before: async (user) => ({ data: { ...user, image: null } }) },
        update: { before: async (user) => ("image" in user ? { data: { ...user, image: null } } : undefined) },
      },
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      requireEmailVerification: true,
      autoSignIn: false,
      revokeSessionsOnPasswordReset: true,
    },
    // Nikhil, 2026-11-23 (#388): confirming an email with its code signs the person in.
    emailVerification: { autoSignInAfterVerification: true },
    socialProviders: config.google ? { google: config.google } : {},
    // #333 Q11: Google links to an existing account only when Google says the email is verified. Google isn't a
    // trusted provider, because Better Auth links a trusted provider's account even when its email is unverified.
    account: { accountLinking: { enabled: true } },
    session: { expiresIn: 7 * DAY, updateAge: DAY, cookieCache: { enabled: false } },
    // Better Auth limits only in production by default; Lane's counters live in Postgres everywhere (#333 Q1, Q6).
    // The one custom rule matches no path. Whenever an IP counter's window passes, Better Auth deletes every
    // rate_limit row older than its longest window (60 s by default), which would wipe Lane's 10-minute code
    // counters. A 10-minute window here keeps them.
    rateLimit: {
      enabled: true,
      storage: "database",
      customRules: { "/lane-code-counter-window": { window: CODE_WINDOW_SECONDS, max: CODE_LIMIT } },
    },
    advanced: { ipAddress: { ipAddressHeaders: ["x-vercel-forwarded-for"] } },
    plugins: [
      organization({
        ac,
        roles,
        creatorRole: "admin",
        disableOrganizationDeletion: true,
        requireEmailVerificationOnInvitation: true,
        invitationExpiresIn: 7 * DAY,
        // Better Auth's limits, written down: 100 members and 100 pending invitations per workspace.
        membershipLimit: 100,
        invitationLimit: 100,
        // Awaited, never thrown (Better Auth would swallow it): the invitation row is already written, and the
        // request answers INVITATION_NOT_SENT when the email didn't go, so it can be resent or its link shared.
        // A resend passes the invitation's new expiry, which keeps Resend from dropping it as a duplicate.
        sendInvitationEmail: async ({ id, role, email, organization, inviter, invitation }) => {
          // The role allow-list refused anything else before the invitation was written.
          if (!isWorkspacePermission(role)) return noteNotSent("INVITATION_NOT_SENT");
          await sendForRequest({
            kind: "invitation",
            to: email,
            workspaceName: organization.name,
            inviterName: inviter.user.name,
            role,
            acceptUrl: `${config.baseURL}/invite/${id}`,
            expiresAt: invitation.expiresAt,
          });
        },
        organizationHooks: {
          beforeCreateOrganization: withoutPictureOrData,
          beforeUpdateOrganization: withoutPictureOrData,
          // The role allow-list again, where #369 puts it. beforeEndpoint already refused every request and
          // `auth.api` call; this holds an endpoint called as a plain function, which skips hooks.before.
          beforeCreateInvitation: async ({ invitation }) => refuseRoleNotInLane(invitation.role),
          beforeUpdateMemberRole: async ({ newRole }) => refuseRoleNotInLane(newRole),
        },
        schema: {
          organization: {
            modelName: "organizations",
            additionalFields: {
              plan: { type: "string", input: false, required: false, defaultValue: "free" },
              lastRequestNumber: { type: "number", input: false, required: false, defaultValue: 0 },
              ownerUserId: { type: "string", input: false, required: false },
            },
          },
        },
      }),
      emailOTP({
        otpLength: 6,
        expiresIn: CODE_LIFETIME_SECONDS,
        allowedAttempts: 3,
        // Only a hash of each code is kept, so the verification table never holds one that would sign someone in.
        storeOTP: "hashed",
        disableSignUp: true,
        overrideDefaultEmailVerification: true,
        // Awaited, never thrown (Better Auth would swallow it): the request's answer says when it didn't go. A code
        // request was counted in beforeEndpoint. Sign-up's verification code is counted here, once the account exists;
        // beforeEndpoint already refused a sign-up past the limit.
        sendVerificationOTP: async ({ email, otp, type }) => {
          if (!isCodeType(type)) return;
          if (!requestEmails.getStore()?.codeCounted && !(await countCodeSend(email)))
            return noteNotSent("TOO_MANY_CODES");
          await sendForRequest({
            kind: CODE_KINDS[type],
            to: email,
            code: otp,
            expiresInMinutes: CODE_LIFETIME_MINUTES,
          });
        },
      }),
      captcha({
        provider: "cloudflare-turnstile",
        secretKey: config.turnstileSecretKey ?? "",
        endpoints: [...TURNSTILE_PATHS],
      }),
      haveIBeenPwned({ paths: CHECKED_PASSWORD_PATHS }),
      // After haveIBeenPwned, so it wraps the hash that plugin checks in.
      lanePasswordCheck,
      nextCookies(),
    ],
  });
}

type Auth = ReturnType<typeof build>;
let built: { key: string; auth: Auth } | undefined;

/**
 * The one instance, built on first use from the switched-on config. A changed config builds a fresh one. The config
 * holds the secrets, so the instance is kept under a SHA-256 of it, never the config itself.
 */
function getAuth(config: Config): Auth {
  const key = createHash("sha256").update(JSON.stringify(config)).digest("hex");
  if (built?.key !== key) built = { key, auth: build(config) };
  return built.auth;
}

/**
 * Answers one HTTP request to `/api/auth/*`. Each request runs in its own email store, so a send that fails reaches
 * that request's answer and no other's.
 */
export async function handleAuthRequest(config: Config, request: Request): Promise<Response> {
  return withLaneCode(
    config,
    request,
    await requestEmails.run({ codeCounted: false }, () => getAuth(config).handler(request)),
  );
}

/** What every door call passes on from the request: spread it into the call's argument. */
type AsCaller = { headers: Headers };

/**
 * #389 (spec #383): Lane's door to Better Auth for Server Actions. Runs one `auth.api` call as the person whose
 * request this is, in its own email store as the route does, and answers as the browser auth client does: Better
 * Auth's answer, or the code of its refusal. Anything else that goes wrong is thrown, as from any action. Lint lets
 * the Server Actions that need it import it, by name. It checks nothing itself: the action's guard comes first, and
 * the call names its workspace rather than leaving Better Auth its active one.
 *
 *   askAuthServer((api, asCaller) => api.setActiveOrganization({ ...asCaller, body: { organizationId } }))
 *
 * It writes no cookie and renews no session; the app frame's session request does (`auth-client.ts`). No call made
 * here changes the session's token, and a cookie written in a Server Action makes Next draw the page again in the
 * action's answer, which after a switch would be the old page in the new workspace.
 */
export async function askAuthServer<T>(
  call: (api: Auth["api"], asCaller: AsCaller) => Promise<T>,
): Promise<DoorAnswer<T>> {
  const config = betterAuthServer();
  if (!config.on) return { ok: false };
  // `_flag` is how Better Auth's router tells nextCookies that the caller handles cookies.
  const asCaller = {
    headers: new Headers(await headers()),
    query: { disableRefresh: true },
    _flag: "router",
  } satisfies AsCaller & Record<string, unknown>;
  try {
    return {
      ok: true,
      data: await requestEmails.run({ codeCounted: false }, () => call(getAuth(config).api, asCaller)),
    };
  } catch (error) {
    if (!isAPIError(error)) throw error;
    return { ok: false, code: errorCode(error) };
  }
}

/** The path under `/api/auth`, as Better Auth matches it. */
const authPath = (request: Request) => new URL(request.url).pathname.replace(/^\/api\/auth/, "").replace(/\/+$/, "");

/**
 * Gives Lane's own code to the answers Better Auth makes before any endpoint or hook runs, which carry no code or
 * one too broad for Lane's words:
 * - its per-IP limit answers 429 with no code (Lane's TOO_MANY_CODES has one, and is kept);
 * - Turnstile's plugin answers 500 UNKNOWN_ERROR, failing closed with nothing else run, both when siteverify can't
 *   be reached or fails and when TURNSTILE_SECRET_KEY isn't set. Only the first is worth trying again in a minute,
 *   so each gets its own code.
 * Every other answer is passed on untouched, without reading its body.
 */
async function withLaneCode(config: Config, request: Request, response: Response): Promise<Response> {
  const turnstileDown = response.status === 500 && TURNSTILE_PATHS.includes(authPath(request));
  if (response.status !== 429 && !turnstileDown) return response;
  const code = authErrorCode(
    await response
      .clone()
      .json()
      .catch(() => null),
  );
  if (response.status === 429) return code ? response : laneAnswer(response, 429, "RATE_LIMITED");
  if (code !== "UNKNOWN_ERROR") return response;
  return laneAnswer(response, 503, config.turnstileSecretKey ? "HUMAN_CHECK_UNAVAILABLE" : "HUMAN_CHECK_NOT_SET_UP");
}

function laneAnswer(response: Response, status: number, code: keyof typeof AUTH_ERROR_COPY): Response {
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  return Response.json({ code, message: AUTH_ERROR_COPY[code] }, { status, headers });
}
