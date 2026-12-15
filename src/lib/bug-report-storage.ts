import "server-only";
import { localE2eApp } from "./ai-review-stand-in";
import { signUpload, storedObject } from "./attachment-storage";

/**
 * #638 (#595 item 4): where a Bug report's screenshots go, the private `request-attachments` bucket under
 * `bug-reports/<report-id>/`, through the bucket's own calls (src/lib/attachment-storage.ts). Prepare signs one upload
 * per screenshot; File asks which arrived.
 */
export type BugReportStorage = {
  signUpload(path: string): Promise<{ signedUrl: string }>;
  storedObject(path: string): Promise<{ size: number; contentType: string | null } | null>;
};

/** A signed address the stand-in hands out: Supabase's own form, on the project's host, with a token that opens nothing. */
const STAND_IN_TOKEN = "lane-e2e-stand-in";

/**
 * The local stand-in, on the app Playwright starts on a local database: nothing reaches Lane Staging's storage. It
 * signs addresses in Supabase's form on the configured project (which the page's security policy allows), so a spec
 * answers the browser's upload with `page.route` (or lets it fail), and it says every path it signed arrived.
 */
export function standInBugReportStorage(env: Record<string, string | undefined> = process.env): BugReportStorage {
  const signed = new Set<string>();
  const origin = (env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "");
  return {
    async signUpload(path) {
      signed.add(path);
      return {
        signedUrl: `${origin}/storage/v1/object/upload/sign/request-attachments/${path}?token=${STAND_IN_TOKEN}`,
      };
    },
    async storedObject(path) {
      return signed.has(path) ? { size: 1, contentType: null } : null;
    },
  };
}

let standIn: BugReportStorage | null = null;

/** The storage for this server: the private bucket, except on the local e2e app (chosen as `issueFiler` chooses). */
export function bugReportStorage(env: Record<string, string | undefined> = process.env): BugReportStorage {
  if (!localE2eApp(env)) return { signUpload, storedObject };
  standIn ??= standInBugReportStorage(env);
  return standIn;
}
