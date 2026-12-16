import "server-only";
import { localE2eApp } from "./ai-review-stand-in";

/**
 * #637 (#595): the GitHub client Bug reports file through, on the pattern of `messenger.ts`. It posts one issue to the
 * private `Nikhilsharma-lab/lane-bug-reports` repo with `LANE_GITHUB_ISSUES_TOKEN`. A failure comes back as a reason
 * (never thrown) carrying no token or content; an expired token and GitHub being down are both failures the reporter
 * sees as the one "Couldn’t send your report" Alert.
 */
export type IssueToFile = { title: string; body: string; labels: string[] };
export type FiledIssue = { ok: true; number: number } | { ok: false; reason: string };
export type IssueFiler = { file(issue: IssueToFile): Promise<FiledIssue> };

export const BUG_REPORTS_REPO = "Nikhilsharma-lab/lane-bug-reports";
export const BUG_REPORTS_ISSUES_URL = `https://api.github.com/repos/${BUG_REPORTS_REPO}/issues`;

export function githubIssueFiler({ token, fetch: send = fetch }: { token: string; fetch?: typeof fetch }): IssueFiler {
  return {
    async file(issue) {
      try {
        const response = await send(BUG_REPORTS_ISSUES_URL, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: "application/vnd.github+json",
            "Content-Type": "application/json",
            "X-GitHub-Api-Version": "2022-11-28",
          },
          body: JSON.stringify(issue),
          signal: AbortSignal.timeout(10_000),
        });
        if (!response.ok) return { ok: false, reason: `github_${response.status}` };
        const answer = (await response.json().catch(() => null)) as { number?: unknown } | null;
        return typeof answer?.number === "number"
          ? { ok: true, number: answer.number }
          : { ok: false, reason: "github_no_number" };
      } catch (error) {
        return {
          ok: false,
          reason: error instanceof Error && error.name === "TimeoutError" ? "github_timeout" : "github_unreachable",
        };
      }
    },
  };
}

/** A note holding this makes the local stand-in fail, so Playwright can walk the failure Alert. */
export const STAND_IN_FAILURE = "make the stand-in fail";
/** The issue number the stand-in answers. */
export const STAND_IN_ISSUE = 4_000;

/** The local stand-in: files nothing, keeps what it was asked to file, and fails on `STAND_IN_FAILURE`. */
export function standInIssueFiler(): IssueFiler & { issues: IssueToFile[] } {
  const issues: IssueToFile[] = [];
  return {
    issues,
    async file(issue) {
      if (issue.body.includes(STAND_IN_FAILURE)) return { ok: false, reason: "stand_in_failure" };
      issues.push(issue);
      return { ok: true, number: STAND_IN_ISSUE };
    },
  };
}

const standIn = standInIssueFiler();

/**
 * The filer for this server: GitHub, except on the app Playwright starts on a local `lane_test_*` database, which
 * files through the stand-in (chosen as src/lib/ai-review-stand-in.ts chooses its own), so local runs file nothing.
 */
export function issueFiler(token: string, env: Record<string, string | undefined> = process.env): IssueFiler {
  return localE2eApp(env) ? standIn : githubIssueFiler({ token });
}
