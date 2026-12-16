"use server";

import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { db, organizations, profiles } from "@/db";
import { guardActiveMember, type MemberAuth } from "@/lib/auth-guard";
import { countBugReport, roomForBugReport } from "@/lib/bug-report-limit";
import {
  BUG_REPORT_COPY,
  bugReportBody,
  bugReportFolder,
  BUG_REPORT_FAILED,
  bugReportLimitFailure,
  bugReportPagePath,
  bugReportTitle,
  filedScreenshot,
  laneBuild,
  lanePlace,
  parseBugReportText,
  parseScreenshots,
  screenshotFile,
  supabaseProject,
  type BugReportFailure,
  type Screenshot,
} from "@/lib/bug-report-rules";
import { bugReportStorage } from "@/lib/bug-report-storage";
import { bugReports } from "@/lib/feature-switches";
import { issueFiler } from "@/lib/github-issues";

/**
 * #637 and #638 (spec #631, #595, #606): a Bug report's two calls. Every active member reports, in all four roles
 * (guardActiveMember). The workspace comes from the page; identity, the workspace's name, the build and the
 * environment only from the session and this server, and the browser from the request's user-agent. The page path and
 * the screenshots are what the browser supplies. Nothing is stored in Lane's tables: the report is an issue in the
 * private `lane-bug-reports` repo, never a Request, and the workspace never sees it. Its screenshots stay in the
 * private `request-attachments` bucket under `bug-reports/<report-id>/`.
 */
export type { BugReportFailure };
/** One screenshot's upload: the name it is stored under, and the one-time address the browser puts it at. */
export type ScreenshotUpload = { file: string; signedUrl: string };
export type PreparedBugReport = { ok: true; reportId: string; uploads: ScreenshotUpload[] } | BugReportFailure;
export type FiledBugReport = { ok: true } | BugReportFailure;

const FAILED = BUG_REPORT_FAILED;
const REPORT_ID = /^[a-z0-9]{10}$/;
const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

/** A short random ID: the issue body's first line, and the screenshots' folder. */
function newReportId(): string {
  return Array.from(randomBytes(10), (byte) => ALPHABET[byte % ALPHABET.length]).join("");
}

type Admitted = { auth: MemberAuth; text: string; token: string };

/** The switch, the person and the note, checked in that order by both calls. File files with the switch's token. */
async function admitted(orgId: unknown, text: unknown): Promise<Admitted | BugReportFailure> {
  // A page loaded while reports were on files nothing once they are off.
  const switched = bugReports();
  if (!switched.on) return FAILED;
  if (typeof orgId !== "string") return FAILED;
  const auth = await guardActiveMember(orgId, BUG_REPORT_COPY.failed);
  if ("error" in auth) return { kind: auth.sessionExpired ? "session" : "failed", ...auth };
  const parsed = parseBugReportText(text);
  return "error" in parsed ? parsed : { auth, text: parsed.text, token: switched.token };
}

/**
 * Before anything uploads: the switch, the note, the screenshots and the flood limit, then the report's ID and one
 * signed upload per screenshot under the report's folder. The screenshots wait in the browser until now (#606 item 4).
 */
export async function prepareBugReport(input: {
  orgId: string;
  text: string;
  images?: Screenshot[];
}): Promise<PreparedBugReport> {
  const checked = await admitted(input?.orgId, input?.text);
  if ("error" in checked) return checked;
  const screenshots = parseScreenshots(input.images);
  if ("error" in screenshots) return screenshots;
  const room = await roomForBugReport(checked.auth.userId);
  if (!room.allowed) return bugReportLimitFailure(room.retryAfterMs);
  const reportId = newReportId();
  const storage = bugReportStorage();
  try {
    const uploads = await Promise.all(
      screenshots.images.map(async (image, index) => {
        const file = screenshotFile(index, image.type);
        const { signedUrl } = await storage.signUpload(`${bugReportFolder(reportId)}/${file}`, image);
        return { file, signedUrl };
      }),
    );
    return { ok: true, reportId, uploads };
  } catch {
    console.error("[bug-report] Signing screenshot uploads failed");
    return FAILED;
  }
}

/**
 * Files the report as an issue, labelled `bug-report` (and `staging` on Lane Staging). It takes the images Prepare was
 * given, checks them as Prepare does and names them as Prepare did, so it never trusts a name from the browser. It
 * lists each one that is in Storage now with the size and type it was declared with, as Intake's finalize does
 * (`intake/attachment-actions.ts`): one the browser didn't upload, or uploaded as something else, isn't listed.
 */
export async function fileBugReport(input: {
  orgId: string;
  reportId: string;
  text: string;
  pagePath: string;
  images?: Screenshot[];
}): Promise<FiledBugReport> {
  const checked = await admitted(input?.orgId, input?.text);
  if ("error" in checked) return checked;
  if (typeof input.reportId !== "string" || !REPORT_ID.test(input.reportId)) return FAILED;
  const declared = parseScreenshots(input.images);
  if ("error" in declared) return declared;
  const named = declared.images.map((image, index) => ({ ...image, file: screenshotFile(index, image.type) }));
  const { auth, text, token } = checked;
  const room = await roomForBugReport(auth.userId, { say: false });
  if (!room.allowed) return bugReportLimitFailure(room.retryAfterMs);

  const storage = bugReportStorage();
  const folder = bugReportFolder(input.reportId);
  const [[person], [workspace], userAgent, stored] = await Promise.all([
    db.select({ name: profiles.fullName, email: profiles.email }).from(profiles).where(eq(profiles.id, auth.userId)),
    db.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, auth.orgId)),
    headers().then((all) => all.get("user-agent") ?? ""),
    Promise.all(named.map(({ file }) => storage.storedObject(`${folder}/${file}`))),
  ]);
  const project = supabaseProject();
  const arrived = named
    .filter(({ size, type }, index) => stored[index]?.size === size && stored[index]?.contentType === type)
    .map(({ file }) => file);
  const place = lanePlace();
  const filed = await issueFiler(token).file({
    title: bugReportTitle(text),
    body: bugReportBody(
      {
        reportId: input.reportId,
        pagePath: bugReportPagePath(input.pagePath),
        workspace: workspace?.name ?? "",
        name: person?.name ?? "",
        email: person?.email ?? "",
        userAgent,
        build: laneBuild(),
        environment: place.environment,
      },
      text,
      arrived.map((file) => filedScreenshot(project, input.reportId, file)),
    ),
    labels: place.staging ? ["bug-report", "staging"] : ["bug-report"],
  });
  if (filed.ok) {
    await countBugReport(auth.userId);
    return { ok: true };
  }
  console.error(`[bug-report] Filing failed (${filed.reason})`);
  return FAILED;
}
