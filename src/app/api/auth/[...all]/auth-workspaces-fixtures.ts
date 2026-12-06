import { type AuthBrowser, doorInvite } from "@/test/auth-route-browser";

/** The Admin's browser invites `email` as `role` into the browser's active workspace. */
export const invite = (admin: AuthBrowser, email: string, role: unknown, extra: { resend?: boolean } = {}) =>
  doorInvite(admin, { email, role, ...extra });
