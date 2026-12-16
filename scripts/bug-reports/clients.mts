// #640: the deletion's two outside ends. The reports come through Nikhil's own `gh` login (no token in Lane or in
// GitHub's secrets); the screenshots through Lane's server env, the Supabase project's URL and secret key, read from
// a git-ignored env file on Nikhil's machine. No Supabase key goes in GitHub (#595 item 11).
import { REPORTS_REPO, type Report, type ReportsRepo, type ReportStorage, type StoredFile } from "./deletion.mts";

/** Runs `gh` with these arguments and gives back what it printed, or throws with what it said. */
export type GhRunner = (args: string[]) => Promise<string>;

type GhIssue = { number: number; state: string; closedAt: string | null; body: string; labels: { name: string }[] };

export function ghReportsRepo(gh: GhRunner): ReportsRepo {
  return {
    description: `${REPORTS_REPO} (gh)`,
    async list() {
      const issues = JSON.parse(
        await gh([
          "issue",
          "list",
          "--repo",
          REPORTS_REPO,
          "--state",
          "all",
          "--label",
          "bug-report",
          "--limit",
          "100000",
          "--json",
          "number,state,closedAt,body,labels",
        ]),
      ) as GhIssue[];
      return issues.map(
        (issue): Report => ({
          number: issue.number,
          open: issue.state === "OPEN",
          closedAt: issue.closedAt ? new Date(issue.closedAt) : null,
          body: issue.body,
          staging: issue.labels.some((label) => label.name === "staging"),
        }),
      );
    },
    async delete(number) {
      await gh(["issue", "delete", String(number), "--repo", REPORTS_REPO, "--yes"]);
    },
  };
}

/** The two calls of supabase-js's bucket API (`createClient(…).storage.from(bucket)`) the deletion uses. */
export type StorageApi = {
  list(
    prefix: string,
    options: { limit: number; offset: number; sortBy: { column: string; order: string } },
  ): Promise<{
    data: { name: string; id: string | null; created_at: string | null }[] | null;
    error: { message: string } | null;
  }>;
  remove(paths: string[]): Promise<{ data: unknown; error: { message: string } | null }>;
};

const ROOT = "bug-reports";

export function storageReportFiles(api: StorageApi, description: string, page = 1000): ReportStorage {
  const listed = async (prefix: string) => {
    const entries: { name: string; id: string | null; created_at: string | null }[] = [];
    for (let offset = 0; ; offset += page) {
      const { data, error } = await api.list(prefix, {
        limit: page,
        offset,
        sortBy: { column: "name", order: "asc" },
      });
      if (error || !data) throw new Error(`Listing ${prefix} failed: ${error?.message ?? "no answer"}`);
      entries.push(...data);
      if (data.length < page) return entries;
    }
  };
  return {
    description,
    async files() {
      const files: StoredFile[] = [];
      // Storage lists a folder as an entry with no id. Report folders hold files only (`screenshot-<n>.<ext>`).
      for (const folder of (await listed(ROOT)).filter((entry) => entry.id === null)) {
        for (const entry of await listed(`${ROOT}/${folder.name}`)) {
          if (entry.id === null) continue;
          files.push({ path: `${ROOT}/${folder.name}/${entry.name}`, createdAt: new Date(entry.created_at ?? 0) });
        }
      }
      return files;
    },
    async remove(paths) {
      const { error } = await api.remove([...paths]);
      if (error) throw new Error(error.message);
    },
  };
}
