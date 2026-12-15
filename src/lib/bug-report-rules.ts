/**
 * #637 (spec #631, #595, #606): the rules and words of a Bug report, shared by the popup and its Server Actions. A
 * Bug report is a message to Lane's operator about Lane itself going wrong (GLOSSARY.md, "Talking to Lane"); it is
 * never a Request, and the reporter's workspace never sees it. The words are the ones Nikhil approved on PR #642.
 */

type Env = Record<string, string | undefined>;

/** "What went wrong?" holds at most this many characters (#606). Its counter follows Lane's one rule, from 4,000. */
export const BUG_REPORT_MAX = 5_000;
/** Reports per person in any hour (#606). */
export const BUG_REPORTS_PER_HOUR = 5;
export const BUG_REPORT_EMAIL = "uselaneapp@gmail.com";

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
  shortcutMac: "⌘↵ to send",
  shortcutOther: "Ctrl+Enter to send",
  cancel: "Cancel",
  send: "Send report",
  tryAgain: "Try again",
  sent: "Report sent. Thanks for telling us.",
  /** The Alert for every failure but the limit: an expired token, GitHub down, a stale page. */
  failed: `Couldn’t send your report. Try again, or email ${BUG_REPORT_EMAIL}.`,
} as const;

/** The Alert for the flood limit, in the real minutes until a report leaves the hour. */
export function bugReportLimitMessage(retryAfterMs: number): string {
  const minutes = Math.max(1, Math.ceil(retryAfterMs / 60_000));
  return `You’ve sent ${BUG_REPORTS_PER_HOUR} reports in the last hour. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`;
}

/** The note as it is filed, or the refusal: one non-space character at least, 5,000 characters at most. */
export function parseBugReportText(text: unknown): { text: string } | { error: string } {
  if (typeof text !== "string" || !text.trim()) return { error: BUG_REPORT_COPY.noteEmpty };
  // The field's maxLength stops the browser at 5,000, so only a crafted call gets here.
  if (text.length > BUG_REPORT_MAX) return { error: BUG_REPORT_COPY.failed };
  return { text };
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

/** Lane's build: the deployed commit, short, or "local" off Vercel. */
export function laneBuild(env: Env = process.env): string {
  return env.VERCEL_GIT_COMMIT_SHA?.trim().slice(0, 7) || "local";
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
 * fence is longer than any run of backticks in the note, so nothing in it can close the fence.
 */
export function bugReportBody(facts: BugReportFacts, text: string): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(Math.max(3, longest + 1));
  return [
    `Report ID: ${facts.reportId}`,
    "",
    `- Page: ${code(facts.pagePath)}`,
    `- Workspace: ${code(facts.workspace)}`,
    `- Name: ${code(facts.name)}`,
    `- Email: ${code(facts.email)}`,
    `- Browser: ${code(browserName(facts.userAgent))}`,
    `- User agent: ${code(facts.userAgent.slice(0, PATH_LENGTH))}`,
    `- Lane build: ${code(facts.build)}`,
    `- Environment: ${code(facts.environment)}`,
    "",
    fence,
    text,
    fence,
    "",
  ].join("\n");
}
