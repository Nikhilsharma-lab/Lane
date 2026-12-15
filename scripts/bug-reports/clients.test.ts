// #640: the deletion's two outside ends, each with what it talks to made up: `gh` as a runner that answers what the
// real CLI prints, and Supabase Storage as the `list`/`remove` of supabase-js's bucket API.
import { describe, expect, it } from "vitest";
import { ghReportsRepo, storageReportFiles, type StorageApi } from "./clients.mts";

describe("the reports repo through gh", () => {
  it("lists every bug-report issue, open and closed, and deletes one by number", async () => {
    const calls: string[][] = [];
    const repo = ghReportsRepo(async (args) => {
      calls.push(args);
      if (args[1] === "list")
        return JSON.stringify([
          { number: 3, state: "OPEN", closedAt: null, body: "Report ID: aaaaaaaaaa", labels: [{ name: "bug-report" }] },
          {
            number: 4,
            state: "CLOSED",
            closedAt: "2026-09-01T09:00:00Z",
            body: "Report ID: bbbbbbbbbb",
            labels: [{ name: "bug-report" }, { name: "staging" }],
          },
        ]);
      return "";
    });

    expect(await repo.list()).toEqual([
      { number: 3, open: true, closedAt: null, body: "Report ID: aaaaaaaaaa", staging: false },
      {
        number: 4,
        open: false,
        closedAt: new Date("2026-09-01T09:00:00Z"),
        body: "Report ID: bbbbbbbbbb",
        staging: true,
      },
    ]);
    const [list] = calls;
    expect(list.slice(0, 2)).toEqual(["issue", "list"]);
    expect(list).toEqual(expect.arrayContaining(["--repo", "Nikhilsharma-lab/lane-bug-reports", "--state", "all"]));
    expect(list).toEqual(expect.arrayContaining(["--label", "bug-report"]));

    await repo.delete(4);
    expect(calls[1]).toEqual(["issue", "delete", "4", "--repo", "Nikhilsharma-lab/lane-bug-reports", "--yes"]);
  });
});

describe("the screenshots in Storage", () => {
  it("lists every file in every report folder with when it was made, page by page, and removes paths", async () => {
    const entry = (name: string, created?: string) =>
      created ? { name, id: `id-${name}`, created_at: created } : { name, id: null, created_at: null };
    const tree: Record<string, ReturnType<typeof entry>[]> = {
      "bug-reports": [entry("aaaaaaaaaa"), entry("bbbbbbbbbb")],
      "bug-reports/aaaaaaaaaa": [
        entry("screenshot-1.png", "2026-12-01T10:00:00Z"),
        entry("screenshot-2.png", "2026-12-01T10:00:01Z"),
      ],
      "bug-reports/bbbbbbbbbb": [entry("screenshot-1.webp", "2026-11-01T10:00:00Z")],
    };
    const removed: string[][] = [];
    const api: StorageApi = {
      async list(prefix, { limit, offset }) {
        return { data: (tree[prefix] ?? []).slice(offset, offset + limit), error: null };
      },
      async remove(paths) {
        removed.push(paths);
        return { data: [], error: null };
      },
    };
    const storage = storageReportFiles(api, "request-attachments in Supabase project made-up", 1);

    expect(await storage.files()).toEqual([
      { path: "bug-reports/aaaaaaaaaa/screenshot-1.png", createdAt: new Date("2026-12-01T10:00:00Z") },
      { path: "bug-reports/aaaaaaaaaa/screenshot-2.png", createdAt: new Date("2026-12-01T10:00:01Z") },
      { path: "bug-reports/bbbbbbbbbb/screenshot-1.webp", createdAt: new Date("2026-11-01T10:00:00Z") },
    ]);
    await storage.remove(["bug-reports/bbbbbbbbbb/screenshot-1.webp"]);
    expect(removed).toEqual([["bug-reports/bbbbbbbbbb/screenshot-1.webp"]]);
  });

  it("throws Storage's own message when listing fails, so the run stops before deleting anything", async () => {
    const api: StorageApi = {
      async list() {
        return { data: null, error: { message: "Invalid key" } };
      },
      async remove() {
        return { data: null, error: { message: "unused" } };
      },
    };
    await expect(storageReportFiles(api, "made-up").files()).rejects.toThrow("Invalid key");
  });
});
