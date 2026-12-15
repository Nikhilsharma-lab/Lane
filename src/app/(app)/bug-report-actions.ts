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
  bugReportLimitMessage,
  bugReportPagePath,
  bugReportTitle,
  laneBuild,
  lanePlace,
  parseBugReportText,
} from "@/lib/bug-report-rules";
import { bugReports } from "@/lib/feature-switches";
import { issueFiler } from "@/lib/github-issues";

/**
 * #637 (spec #631, #595, #606): a Bug report's two calls. Every active member reports, in all four roles
 * (guardActiveMember). The workspace comes from the page; identity, the workspace's name, the build and the
 * environment only from the session and this server, and the browser from the request's user-agent. The page path is
 * the one fact the browser supplies. Nothing is stored in Lane: the report is an issue in the private
 * `lane-bug-reports` repo, never a Request, and the workspace never sees it.
 */
export type BugReportFailure = { error: string; sessionExpired?: true };
export type PreparedBugReport = { ok: true; reportId: string; uploads: [] } | BugReportFailure;
export type FiledBugReport = { ok: true } | BugReportFailure;

const FAILED = { error: BUG_REPORT_COPY.failed };
const REPORT_ID = /^[a-z0-9]{10}$/;
const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

/** A short random ID: the issue body's first line, and (with #638) the screenshots' folder. */
function newReportId(): string {
  return Array.from(randomBytes(10), (byte) => ALPHABET[byte % ALPHABET.length]).join("");
}

/** The switch, the person and the note, checked in that order by both calls. */
async function admitted(orgId: unknown, text: unknown): Promise<{ auth: MemberAuth; text: string } | BugReportFailure> {
  // A page loaded while reports were on files nothing once they are off.
  if (!bugReports().on) return FAILED;
  if (typeof orgId !== "string") return FAILED;
  const auth = await guardActiveMember(orgId, BUG_REPORT_COPY.failed);
  if ("error" in auth) return auth;
  const parsed = parseBugReportText(text);
  return "error" in parsed ? parsed : { auth, text: parsed.text };
}

/**
 * Before anything uploads: the switch, the note and the flood limit, then the report's ID. Screenshots arrive with
 * #638, which adds one signed upload URL per image here; until then there are none.
 */
export async function prepareBugReport(input: { orgId: string; text: string }): Promise<PreparedBugReport> {
  const checked = await admitted(input?.orgId, input?.text);
  if ("error" in checked) return checked;
  const room = await roomForBugReport(checked.auth.userId);
  if (!room.allowed) return { error: bugReportLimitMessage(room.retryAfterMs) };
  return { ok: true, reportId: newReportId(), uploads: [] };
}

/** Files the report as an issue, labelled `bug-report` (and `staging` on Lane Staging). */
export async function fileBugReport(input: {
  orgId: string;
  reportId: string;
  text: string;
  pagePath: string;
}): Promise<FiledBugReport> {
  const checked = await admitted(input?.orgId, input?.text);
  if ("error" in checked) return checked;
  const switched = bugReports();
  if (!switched.on || typeof input.reportId !== "string" || !REPORT_ID.test(input.reportId)) return FAILED;
  const { auth, text } = checked;
  const counted = await countBugReport(auth.userId);
  if (!counted.allowed) return { error: bugReportLimitMessage(counted.retryAfterMs) };

  const [[person], [workspace], userAgent] = await Promise.all([
    db.select({ name: profiles.fullName, email: profiles.email }).from(profiles).where(eq(profiles.id, auth.userId)),
    db.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, auth.orgId)),
    headers().then((all) => all.get("user-agent") ?? ""),
  ]);
  const place = lanePlace();
  const filed = await issueFiler(switched.token).file({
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
    ),
    labels: place.staging ? ["bug-report", "staging"] : ["bug-report"],
  });
  if (filed.ok) return { ok: true };
  console.error(`[bug-report] Filing failed (${filed.reason})`);
  return FAILED;
}
