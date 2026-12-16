import "server-only";
import { localE2eApp } from "./ai-review-stand-in";
import { signUpload, storedObject } from "./attachment-storage";
import type { Screenshot } from "./bug-report-rules";

/**
 * #638 (#595 item 4): where a Bug report's screenshots go, the private `request-attachments` bucket under
 * `bug-reports/<report-id>/`, through the bucket's own calls (src/lib/attachment-storage.ts). Prepare signs one upload
 * per screenshot, with the image it was declared as; File asks which arrived, and as what.
 */
export type BugReportStorage = {
  signUpload(path: string, declared: Screenshot): Promise<{ signedUrl: string }>;
  storedObject(path: string): Promise<{ size: number; contentType: string | null } | null>;
};

/** A signed address the stand-in hands out: Supabase's own form, on the project's host, with a token that opens nothing. */
const STAND_IN_TOKEN = "lane-e2e-stand-in";

/**
 * The local stand-in, on the app Playwright starts on a local database: nothing reaches Lane Staging's storage. It
 * signs addresses in Supabase's form on the configured project (which the page's security policy allows), so a spec
 * answers the browser's upload with `page.route` (or lets it fail), and it says every path it signed arrived as it was
 * declared.
 */
export function standInBugReportStorage(env: Record<string, string | undefined> = process.env): BugReportStorage {
  const signed = new Map<string, { size: number; contentType: string }>();
  const origin = (env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "");
  return {
    async signUpload(path, declared) {
      signed.set(path, { size: declared.size, contentType: declared.type });
      return {
        signedUrl: `${origin}/storage/v1/object/upload/sign/request-attachments/${path}?token=${STAND_IN_TOKEN}`,
      };
    },
    async storedObject(path) {
      return signed.get(path) ?? null;
    },
  };
}

let standIn: BugReportStorage | null = null;

/** The storage for this server: the private bucket, except on the local e2e app (chosen as `issueFiler` chooses). */
export function bugReportStorage(env: Record<string, string | undefined> = process.env): BugReportStorage {
  if (!localE2eApp(env)) return { signUpload: (path) => signUpload(path), storedObject };
  standIn ??= standInBugReportStorage(env);
  return standIn;
}
