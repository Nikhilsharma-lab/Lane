/**
 * #637 (spec #631, #595, #606): the rules and words of a Bug report, shared by the popup and its Server Actions. A
 * Bug report is a message to Lane's operator about Lane itself going wrong (GLOSSARY.md, "Talking to Lane"); it is
 * never a Request, and the reporter's workspace never sees it. The words are the ones Nikhil approved on PR #642.
 */
import { OFFLINE_ANSWER } from "./failure-messages";

type Env = Record<string, string | undefined>;

/** "What went wrong?" holds at most this many characters (#606). Its counter follows Lane's one rule, from 4,000. */
export const BUG_REPORT_MAX = 5_000;
/** Reports per person in any hour (#606). */
export const BUG_REPORTS_PER_HOUR = 5;
export const BUG_REPORT_EMAIL = "uselaneapp@gmail.com";

const FAILED_TITLE = "Couldn’t send your report.";
const FAILED_HINT = "Try again, or email";

export const BUG_REPORT_COPY = {
  row: "Report a bug",
  badge: "Beta",
  title: "Report a bug",
  description: "It goes to the Lane team, not to your workspace.",
  noteLabel: "What went wrong?",
  noteHint: "What you did, what you expected, and what happened instead.",
  noteEmpty: "Say what went wrong before sending.",
  sentWith: "Sent with your report",
  facts: {
    page: "Page",
    workspace: "Workspace",
    name: "Name",
    email: "Email",
    browser: "Browser",
    build: "Lane build",
  },
  screenshots: "Add screenshots",
  screenshotsHint: "Up to 3 images, 10 MB each. You can also paste one into the note.",
  /** The reasons a screenshot is refused, beside its name (#638). */
  notAnImage: "Only PNG, JPG or WebP images.",
  tooLarge: "Larger than 10 MB.",
  tooMany: "Only 3 images per report.",
  shortcutMac: "⌘↵ to send",
  shortcutOther: "Ctrl+Enter to send",
  cancel: "Cancel",
  send: "Send report",
  tryAgain: "Try again",
  sent: "Report sent. Thanks for telling us.",
  /** The Alert for every failure but the limit: an expired token, GitHub down, a stale page. */
  failed: `${FAILED_TITLE} ${FAILED_HINT} ${BUG_REPORT_EMAIL}.`,
  /** The same Alert, in parts: its title, then the hint with the address as a link and a full stop. */
  failedTitle: FAILED_TITLE,
  failedHint: FAILED_HINT,
  /** Offline, nothing is sent: Lane's shared answer. */
  offline: OFFLINE_ANSWER,
} as const;

/**
 * Why a report didn't send, which the popup picks its Alert by: the one generic failure, the flood limit, an empty
 * note, an ended session, or (in the browser only) offline.
 */
export type BugReportFailureKind = "failed" | "limit" | "note" | "session" | "offline";
export type BugReportFailure = { kind: BugReportFailureKind; error: string; sessionExpired?: true };
export const BUG_REPORT_FAILED: BugReportFailure = { kind: "failed", error: BUG_REPORT_COPY.failed };

/** The flood limit's refusal, in the real minutes until a report leaves the hour. */
export function bugReportLimitFailure(retryAfterMs: number): BugReportFailure {
  const minutes = Math.max(1, Math.ceil(retryAfterMs / 60_000));
  const error = `You’ve sent ${BUG_REPORTS_PER_HOUR} reports in the last hour. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`;
  return { kind: "limit", error };
}

/** The note as it is filed, or the refusal: one non-space character at least, 5,000 characters at most. */
export function parseBugReportText(text: unknown): { text: string } | BugReportFailure {
  if (typeof text !== "string" || !text.trim()) return { kind: "note", error: BUG_REPORT_COPY.noteEmpty };
  // The field's maxLength stops the browser at 5,000, so only a crafted call gets here.
  if (text.length > BUG_REPORT_MAX) return BUG_REPORT_FAILED;
  return { text };
}

/** #638 (#606 item 1): screenshots are optional images, three at most, 10 MB each, with no total cap. */
export const MAX_SCREENSHOTS = 3;
export const MAX_SCREENSHOT_BYTES = 10 * 1024 * 1024;
const NAME_LENGTH = 255;
/** The types a screenshot may be, and the extension each is stored under. */
const SCREENSHOT_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
export const SCREENSHOT_ACCEPT = Object.keys(SCREENSHOT_TYPES).join(",");

export type Screenshot = { name: string; type: string; size: number };

/** Why one image can't go with a report, or undefined when it can. `before` counts the images already going. */
export function screenshotRefusal(image: Screenshot, before: number): string | undefined {
  if (!(image.type in SCREENSHOT_TYPES)) return BUG_REPORT_COPY.notAnImage;
  if (image.size > MAX_SCREENSHOT_BYTES) return BUG_REPORT_COPY.tooLarge;
  if (before >= MAX_SCREENSHOTS) return BUG_REPORT_COPY.tooMany;
  return undefined;
}

/**
 * The screenshots as Prepare takes them, or the refusal. The popup lets only what `screenshotRefusal` allows reach
 * Send, so a refusal here means a crafted call, and it gets the one generic failure.
 */
export function parseScreenshots(input: unknown): { images: Screenshot[] } | BugReportFailure {
  const refused = BUG_REPORT_FAILED;
  if (input === undefined) return { images: [] };
  if (!Array.isArray(input) || input.length > MAX_SCREENSHOTS) return refused;
  const images: Screenshot[] = [];
  for (const image of input as Partial<Screenshot>[]) {
    const { name, type, size } = image ?? {};
    if (typeof name !== "string" || typeof type !== "string" || typeof size !== "number") return refused;
    if (!name.trim() || name.length > NAME_LENGTH || /[\u0000-\u001f\u007f]/.test(name)) return refused;
    if (!Number.isInteger(size) || size <= 0) return refused;
    if (screenshotRefusal({ name, type, size }, images.length)) return refused;
    images.push({ name, type, size });
  }
  return { images };
}

/**
 * Where a report's screenshots live in the private `request-attachments` bucket. Each is stored by its place and type
 * (`screenshot-1.png`), never by the reporter's own file name.
 */
export const bugReportFolder = (reportId: string) => `bug-reports/${reportId}`;
export const screenshotFile = (index: number, type: string) => `screenshot-${index + 1}.${SCREENSHOT_TYPES[type]}`;
const SCREENSHOT_FILE = /^screenshot-[1-3]\.(?:png|jpg|webp)$/;

/** The screenshots File looks for, or null for a list Prepare could not have named. */
export function parseScreenshotFiles(input: unknown): string[] | null {
  if (input === undefined) return [];
  if (!Array.isArray(input) || input.length > MAX_SCREENSHOTS) return null;
  if (!input.every((file) => typeof file === "string" && SCREENSHOT_FILE.test(file))) return null;
  const places = input.map((file: string) => file.slice(0, file.indexOf(".")));
  return new Set(places).size === input.length ? (input as string[]) : null;
}

/** A stored object File may list: Storage's own record says it is a PNG, JPEG or WebP of 10 MB at most. */
export function storedScreenshotOk(stored: { size: number; contentType: string | null } | null): boolean {
  return Boolean(
    stored && stored.size <= MAX_SCREENSHOT_BYTES && stored.contentType && stored.contentType in SCREENSHOT_TYPES,
  );
}

/** The Supabase project Lane runs on, from its storage address (`https://<ref>.supabase.co`), or null. */
export function supabaseProject(env: Env = process.env): string | null {
  try {
    const host = new URL(env.NEXT_PUBLIC_SUPABASE_URL ?? "").hostname;
    return host.match(/^([a-z0-9]{20})\.supabase\.co$/)?.[1] ?? null;
  } catch {
    return null;
  }
}

/** One screenshot that arrived: its Supabase dashboard preview (when the project is known) and its storage path. */
export type FiledScreenshot = { link: string | null; path: string };

export function filedScreenshot(project: string | null, reportId: string, file: string): FiledScreenshot {
  const folder = bugReportFolder(reportId);
  // Studio's own address for a file's preview (useStorageExplorerUrlState.ts): `path` is the folder, `preview` the name.
  const link = project
    ? `https://supabase.com/dashboard/project/${project}/storage/files/buckets/request-attachments?path=${folder}&preview=${file}`
    : null;
  return { link, path: `request-attachments/${folder}/${file}` };
}

const TITLE_LENGTH = 60;
/** `@` and `#` become their full-width forms, so a title can't mention anyone or link an issue. */
const neutralised = (text: string) => text.replaceAll("@", "＠").replaceAll("#", "＃");

/** "Bug report: " and the note's first line, about 60 characters, cut at a whole word where one fits. */
export function bugReportTitle(text: string): string {
  const line = (text.split(/\r?\n/).find((part) => part.trim()) ?? "").replace(/\s+/g, " ").trim();
  if (line.length <= TITLE_LENGTH) return `Bug report: ${neutralised(line)}`;
  const cut = line.slice(0, TITLE_LENGTH + 1);
  const space = cut.lastIndexOf(" ");
  const kept = space > TITLE_LENGTH * 0.6 ? cut.slice(0, space) : line.slice(0, TITLE_LENGTH);
  return `Bug report: ${neutralised(kept.trimEnd())}…`;
}

const PATH_LENGTH = 300;
/** The one fact the browser supplies: cut to its path, with no query string or hash, and length-limited. */
export function bugReportPagePath(input: unknown): string {
  if (typeof input !== "string" || !input.startsWith("/") || input.startsWith("//")) return "/";
  try {
    const path = new URL(input, "https://lane.invalid").pathname;
    return path.slice(0, PATH_LENGTH);
  } catch {
    return "/";
  }
}

/** A user-agent's browser and system, in plain words ("Chrome 131 on macOS"), for the popup and the issue. */
export function browserName(userAgent: string | null | undefined): string {
  const agent = userAgent ?? "";
  const version = (pattern: RegExp) => agent.match(pattern)?.[1];
  const browser =
    (version(/Edg(?:e|A|iOS)?\/(\d+)/) && `Edge ${version(/Edg(?:e|A|iOS)?\/(\d+)/)}`) ||
    (version(/OPR\/(\d+)/) && `Opera ${version(/OPR\/(\d+)/)}`) ||
    (version(/(?:Firefox|FxiOS)\/(\d+)/) && `Firefox ${version(/(?:Firefox|FxiOS)\/(\d+)/)}`) ||
    (version(/(?:Chrome|CriOS)\/(\d+)/) && `Chrome ${version(/(?:Chrome|CriOS)\/(\d+)/)}`) ||
    (/Safari\//.test(agent) && version(/Version\/(\d+)/) && `Safari ${version(/Version\/(\d+)/)}`) ||
    null;
  const system = /iPhone|iPad|iPod/.test(agent)
    ? "iOS"
    : /Android/.test(agent)
      ? "Android"
      : /CrOS/.test(agent)
        ? "ChromeOS"
        : /Mac OS X|Macintosh/.test(agent)
          ? "macOS"
          : /Windows/.test(agent)
            ? "Windows"
            : /Linux/.test(agent)
              ? "Linux"
              : null;
  if (!browser) return system ? `A browser on ${system}` : "Unknown browser";
  return system ? `${browser} on ${system}` : browser;
}

/**
 * Lane's build: the deployed commit, short. Lane's releases deploy a `git archive` through the CLI, which Vercel gives
 * no VERCEL_GIT_COMMIT_SHA, so they pass the commit as LANE_BUILD_COMMIT (`vercel deploy --build-env`) and next.config
 * writes it into the build; a Git deploy has VERCEL_GIT_COMMIT_SHA. On Vercel without either it says "unknown", and
 * "local" off Vercel. The names are spelled out so the build can replace the first one.
 */
export function laneBuild(
  env: Env = {
    LANE_BUILD_COMMIT: process.env.LANE_BUILD_COMMIT,
    VERCEL_GIT_COMMIT_SHA: process.env.VERCEL_GIT_COMMIT_SHA,
    VERCEL: process.env.VERCEL,
  },
): string {
  const commit = env.LANE_BUILD_COMMIT?.trim() || env.VERCEL_GIT_COMMIT_SHA?.trim();
  if (commit) return commit.slice(0, 7);
  return env.VERCEL ? "unknown" : "local";
}

/** Which Lane this is. Lane Staging is its own Vercel project, so its production is still VERCEL_ENV=production. */
export function lanePlace(env: Env = process.env): { environment: string; staging: boolean } {
  const staging =
    env.VERCEL_PROJECT_NAME === "lane-staging" || env.VERCEL_PROJECT_PRODUCTION_URL === "lane-staging.vercel.app";
  if (!env.VERCEL) return { environment: "local", staging: false };
  return { environment: `${staging ? "Lane Staging" : "Lane"}, ${env.VERCEL_ENV || "unknown"}`, staging };
}

/** A value on one line of inline code, so a name or an address can't mention anyone, link or format. */
const code = (value: string) => `\`${value.replace(/`/g, "'").replace(/\s+/g, " ").trim()}\``;

export type BugReportFacts = {
  reportId: string;
  pagePath: string;
  workspace: string;
  name: string;
  email: string;
  userAgent: string;
  build: string;
  environment: string;
};

/**
 * The issue's body (#595): the report ID, the list of what came with it, then the note in a fenced code block. The
 * fence is longer than any run of backticks in the note, so nothing in it can close the fence. Then (#638) each
 * screenshot that arrived, as a link to its preview in Supabase's dashboard with its plain storage path under it: the
 * link's format is Studio's, not a documented one, so the path is the fallback.
 */
export function bugReportBody(facts: BugReportFacts, text: string, screenshots: FiledScreenshot[] = []): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(Math.max(3, longest + 1));
  const listed = screenshots.flatMap(({ link, path }) => {
    const name = path.slice(path.lastIndexOf("/") + 1);
    return link ? [`- [${name}](${link})`, `  ${code(path)}`] : [`- ${code(path)}`];
  });
  return [
    `Report ID: ${facts.reportId}`,
    "",
    `- Page: ${code(facts.pagePath)}`,
    `- Workspace: ${code(facts.workspace)}`,
    `- Name: ${code(facts.name)}`,
    `- Email: ${code(facts.email)}`,
    `- Browser: ${code(browserName(facts.userAgent))}`,
    `- Lane build: ${code(facts.build)}`,
    `- Environment: ${code(facts.environment)}`,
    "",
    fence,
    text,
    fence,
    "",
    ...(listed.length ? ["Screenshots:", "", ...listed, ""] : []),
  ].join("\n");
}
