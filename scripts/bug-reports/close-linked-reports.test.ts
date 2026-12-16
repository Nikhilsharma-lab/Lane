// #640 (#595 item 10): the fallback auto-close, run as the workflow runs it when a Lane issue closes, against a
// made-up GitHub: GraphQL answers how the Lane issue was closed, and the REST call that closes a report is recorded.
import { describe, expect, it } from "vitest";
import { closeLinkedReports, linkedReports } from "./close-linked-reports.mts";

const NIKHIL = "Nikhilsharma-lab";

type Closing = {
  body?: string;
  author?: string;
  editor?: string | null;
  actor?: string;
  closer?: { __typename: "PullRequest"; merged: boolean; baseRefName: string } | { __typename: "Commit" } | null;
};

const LINKED =
  "Fixes the sidebar.\n\nBug report: Nikhilsharma-lab/lane-bug-reports#12\nAlso https://github.com/Nikhilsharma-lab/lane-bug-reports/issues/13";

function madeUpGithub(closing: Closing, { reportStatus = 200 }: { reportStatus?: number } = {}) {
  const closed: { report: number; token: string | null; body: unknown }[] = [];
  const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const token = new Headers(init?.headers).get("authorization");
    if (url === "https://api.github.com/graphql") {
      expect(token).toBe("Bearer lane-token");
      return Response.json({
        data: {
          repository: {
            issue: {
              body: closing.body ?? LINKED,
              author: { login: closing.author ?? NIKHIL },
              editor: closing.editor === undefined ? null : closing.editor && { login: closing.editor },
              timelineItems: {
                nodes: [{ actor: { login: closing.actor ?? NIKHIL }, closer: closing.closer ?? null }],
              },
            },
          },
        },
      });
    }
    const report = /^https:\/\/api\.github\.com\/repos\/Nikhilsharma-lab\/lane-bug-reports\/issues\/(\d+)$/.exec(url);
    if (report && init?.method === "PATCH") {
      closed.push({ report: Number(report[1]), token, body: JSON.parse(String(init.body)) });
      return new Response("{}", { status: reportStatus });
    }
    throw new Error(`Unexpected call: ${url}`);
  }) as typeof globalThis.fetch;
  return { fetch, closed };
}

async function closing(closingAs: Closing, options: { reportsToken?: string; reportStatus?: number } = {}) {
  const github = madeUpGithub(closingAs, options);
  const lines: string[] = [];
  const result = await closeLinkedReports({
    laneRepo: "Nikhilsharma-lab/Lane",
    issue: 700,
    laneToken: "lane-token",
    reportsToken: "reportsToken" in options ? options.reportsToken : "reports-token",
    fetch: github.fetch,
    print: (line) => lines.push(line),
  });
  return { ...result, closed: github.closed, output: lines.join("\n") };
}

describe("which reports a Lane issue links", () => {
  it("reads both forms of link to lane-bug-reports, once each, and no other repo's", () => {
    expect(
      linkedReports(
        `${LINKED}\nnikhilsharma-lab/LANE-BUG-REPORTS#12\nNikhilsharma-lab/Lane#5\nhttps://github.com/someone/lane-bug-reports/issues/9`,
      ),
    ).toEqual([12, 13]);
  });
});

describe("closing the linked reports", () => {
  it("closes each linked report when Nikhil closed the Lane issue", async () => {
    const { ok, closed } = await closing({ actor: NIKHIL });
    expect(ok).toBe(true);
    expect(closed).toEqual([
      { report: 12, token: "Bearer reports-token", body: { state: "closed", state_reason: "completed" } },
      { report: 13, token: "Bearer reports-token", body: { state: "closed", state_reason: "completed" } },
    ]);
  });

  it("closes them when a pull request merged into main closed it, whoever merged it", async () => {
    const { closed } = await closing({
      actor: "someone-who-merged",
      closer: { __typename: "PullRequest", merged: true, baseRefName: "main" },
    });
    expect(closed.map((one) => one.report)).toEqual([12, 13]);
  });

  it("closes nothing when someone else closed it by hand", async () => {
    const { ok, closed, output } = await closing({ actor: "someone-else" });
    expect(ok).toBe(true);
    expect(closed).toEqual([]);
    expect(output).toContain("someone-else closed #700 by hand");
  });

  it("closes nothing when a commit, or a pull request into another branch, closed it for someone else", async () => {
    expect((await closing({ actor: "someone-else", closer: { __typename: "Commit" } })).closed).toEqual([]);
    expect(
      (
        await closing({
          actor: "someone-else",
          closer: { __typename: "PullRequest", merged: true, baseRefName: "release" },
        })
      ).closed,
    ).toEqual([]);
  });

  it("closes nothing when someone other than Nikhil wrote the issue's links", async () => {
    const byOther = await closing({ author: "outsider" });
    expect(byOther.closed).toEqual([]);
    expect(byOther.output).toContain("outsider wrote #700's description");
    // Nikhil edited an outsider's issue last, so the links are his.
    expect((await closing({ author: "outsider", editor: NIKHIL })).closed.map((one) => one.report)).toEqual([12, 13]);
    expect((await closing({ author: NIKHIL, editor: "outsider" })).closed).toEqual([]);
  });

  it("does nothing, and says so, when the issue links no report", async () => {
    const { ok, closed, output } = await closing({ body: "Nothing linked." });
    expect(ok).toBe(true);
    expect(closed).toEqual([]);
    expect(output).toContain("links no Bug report");
  });

  it.each([
    ["empty", ""],
    ["unset", undefined],
  ])(
    "skips quietly, reading and closing nothing, while the token is %s (the fallback is on trial)",
    async (_, token) => {
      let calls = 0;
      const lines: string[] = [];
      const { ok } = await closeLinkedReports({
        laneRepo: "Nikhilsharma-lab/Lane",
        issue: 700,
        laneToken: "lane-token",
        reportsToken: token,
        fetch: (async () => {
          calls++;
          throw new Error("no call expected");
        }) as typeof globalThis.fetch,
        print: (line) => lines.push(line),
      });
      expect(ok).toBe(true);
      expect(calls).toBe(0);
      expect(lines).toEqual(["LANE_BUG_REPORTS_CLOSE_TOKEN isn't set, so this fallback is off. Nothing closed."]);
    },
  );

  it("fails the run when GitHub refuses to close a report, after trying each", async () => {
    const { ok, closed, output } = await closing({ actor: NIKHIL }, { reportStatus: 404 });
    expect(ok).toBe(false);
    expect(closed).toHaveLength(2);
    expect(output).toContain("lane-bug-reports#12 wasn't closed (HTTP 404)");
  });
});
