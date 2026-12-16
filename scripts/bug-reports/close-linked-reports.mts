// #640 (spec #631, #595 item 10): the FALLBACK auto-close. It stays only if Nikhil's staging test shows that
// `Fixes Nikhilsharma-lab/lane-bug-reports#n` in a Lane PR doesn't close the report on its own
// (docs/agents/triage-labels.md, docs/operations/bug-reports.md "Closing a report with its fix").
//
// .github/workflows/close-bug-reports.yml runs it when a Lane issue closes. It closes each report the issue links
// (`Nikhilsharma-lab/lane-bug-reports#n`, or the issue's address) only when:
// - Nikhil wrote the links: he wrote the issue's description, or edited it last (Lane is public, so anyone can open an
//   issue naming a report);
// - and Nikhil closed the issue, or a pull request merged into main closed it.
// It reads the Lane issue with the workflow's own GITHUB_TOKEN and closes reports with LANE_BUG_REPORTS_CLOSE_TOKEN,
// a fine-grained token for lane-bug-reports with Issues: write and nothing else.

import { pathToFileURL } from "node:url";

const OWNER = "Nikhilsharma-lab";
const REPORTS = "lane-bug-reports";
const MAIN = "main";

/** The report numbers a Lane issue's description links, in order, once each. */
export function linkedReports(body: string): number[] {
  const links = new RegExp(
    String.raw`(?:^|[^\w/.-])${OWNER}/${REPORTS}#(\d+)\b|https://github\.com/${OWNER}/${REPORTS}/issues/(\d+)\b`,
    "gi",
  );
  return [...new Set([...body.matchAll(links)].map((match) => Number(match[1] ?? match[2])))];
}

type Closer = { __typename: "PullRequest"; merged: boolean; baseRefName: string } | { __typename: string } | null;
type LaneIssue = {
  body: string;
  author: { login: string } | null;
  editor: { login: string } | null;
  timelineItems: { nodes: { actor: { login: string } | null; closer: Closer }[] };
};

const QUERY = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    issue(number: $number) {
      body
      author { login }
      editor { login }
      timelineItems(itemTypes: [CLOSED_EVENT], last: 1) {
        nodes { ... on ClosedEvent { actor { login } closer { __typename ... on PullRequest { merged baseRefName } } } }
      }
    }
  }
}`;

const api = (token: string) => ({
  Authorization: `Bearer ${token}`,
  Accept: "application/vnd.github+json",
  "Content-Type": "application/json",
  "X-GitHub-Api-Version": "2022-11-28",
});

export async function closeLinkedReports({
  laneRepo,
  issue,
  laneToken,
  reportsToken,
  fetch: send = fetch,
  print,
}: {
  /** `owner/name` of the repo whose issue closed. */
  laneRepo: string;
  issue: number;
  laneToken: string;
  reportsToken: string | undefined;
  fetch?: typeof fetch;
  print: (line: string) => void;
}): Promise<{ ok: boolean }> {
  // On trial until Nikhil's keyword test decides: with no secret set, the workflow does nothing and fails nothing.
  if (!reportsToken) {
    print("LANE_BUG_REPORTS_CLOSE_TOKEN isn't set, so this fallback is off. Nothing closed.");
    return { ok: true };
  }
  const [owner, name] = laneRepo.split("/");
  const answer = await send("https://api.github.com/graphql", {
    method: "POST",
    headers: api(laneToken),
    body: JSON.stringify({ query: QUERY, variables: { owner, name, number: issue } }),
  });
  const read = (await answer.json().catch(() => null)) as { data?: { repository?: { issue?: LaneIssue } } } | null;
  const lane = read?.data?.repository?.issue;
  if (!answer.ok || !lane) {
    print(`::error::Couldn't read ${laneRepo}#${issue} (HTTP ${answer.status}).`);
    return { ok: false };
  }

  const reports = linkedReports(lane.body ?? "");
  if (!reports.length) {
    print(`#${issue} links no Bug report. Nothing to close.`);
    return { ok: true };
  }
  const writer = (lane.editor ?? lane.author)?.login ?? "a deleted account";
  if (writer !== OWNER) {
    print(`${writer} wrote #${issue}'s description last, not ${OWNER}, so its links aren't trusted. Nothing closed.`);
    return { ok: true };
  }
  const closedBy = lane.timelineItems.nodes.at(-1);
  const closer = closedBy?.closer;
  const byMergedPr =
    closer?.__typename === "PullRequest" && "merged" in closer && closer.merged && closer.baseRefName === MAIN;
  const actor = closedBy?.actor?.login ?? "someone";
  if (actor !== OWNER && !byMergedPr) {
    const how = closer
      ? `with a ${closer.__typename === "Commit" ? "commit" : "pull request not merged into main"}`
      : "by hand";
    print(`${actor} closed #${issue} ${how}: only ${OWNER} or a pull request merged into main closes its reports.`);
    return { ok: true };
  }
  let ok = true;
  for (const report of reports) {
    const closed = await send(`https://api.github.com/repos/${OWNER}/${REPORTS}/issues/${report}`, {
      method: "PATCH",
      headers: api(reportsToken),
      body: JSON.stringify({ state: "closed", state_reason: "completed" }),
    });
    if (closed.ok) print(`Closed ${REPORTS}#${report}, linked from #${issue}.`);
    else {
      ok = false;
      print(`::error::${REPORTS}#${report} wasn't closed (HTTP ${closed.status}).`);
    }
  }
  return { ok };
}

// Run by the workflow (`node scripts/bug-reports/close-linked-reports.mts`), not when a test imports it.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const issue = Number(process.env.LANE_ISSUE);
  const { ok } = await closeLinkedReports({
    laneRepo: process.env.GITHUB_REPOSITORY ?? "",
    issue,
    laneToken: process.env.GITHUB_TOKEN ?? "",
    reportsToken: process.env.LANE_BUG_REPORTS_CLOSE_TOKEN,
    print: (line) => console.log(line),
  });
  process.exit(ok ? 0 : 1);
}
