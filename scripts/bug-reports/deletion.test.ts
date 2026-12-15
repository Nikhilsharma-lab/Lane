// #640 (spec #631, #595 item 11): the monthly deletion's age rules, run against a made-up reports repo and a made-up
// bucket with a fixed clock. Each test checks what is left in the repo and the bucket, and what the run printed.
import { describe, expect, it } from "vitest";
import { bugReportBody } from "@/lib/bug-report-rules";
import { deleteBugReports, type Report, type ReportsRepo, type ReportStorage, type StoredFile } from "./deletion.mts";

const NOW = new Date("2026-12-15T12:00:00Z");
const ago = ({ days = 0, hours = 0, minutes = 0 }) =>
  new Date(NOW.getTime() - ((days * 24 + hours) * 60 + minutes) * 60_000);

const body = (reportId: string, email = "ana@example.test") =>
  `Report ID: ${reportId}\n\n- Page: \`/requests\`\n- Email: \`${email}\`\n\n\`\`\`\nIt broke\n\`\`\`\n`;

function report(number: number, reportId: string, closedAt: Date | null, more: Partial<Report> = {}): Report {
  return { number, open: closedAt === null, closedAt, body: body(reportId), staging: true, ...more };
}

function fakeRepo(reports: Report[]): ReportsRepo & { left: () => number[] } {
  const held = new Map(reports.map((one) => [one.number, one]));
  return {
    description: "made-up lane-bug-reports",
    async list() {
      return [...held.values()];
    },
    async delete(number) {
      held.delete(number);
    },
    left: () => [...held.keys()].sort((a, b) => a - b),
  };
}

function fakeStorage(files: StoredFile[]): ReportStorage & { left: () => string[] } {
  const held = new Map(files.map((file) => [file.path, file]));
  return {
    description: "made-up request-attachments",
    async files() {
      return [...held.values()];
    },
    async remove(paths) {
      for (const path of paths) held.delete(path);
    },
    left: () => [...held.keys()].sort(),
  };
}

const file = (path: string, createdAt: Date): StoredFile => ({ path, createdAt });

async function run(
  repo: ReturnType<typeof fakeRepo>,
  storage: ReturnType<typeof fakeStorage>,
  options: { delete?: boolean; staging?: boolean; email?: string } = {},
) {
  const lines: string[] = [];
  const result = await deleteBugReports({
    repo,
    storage,
    now: NOW,
    staging: options.staging ?? true,
    delete: options.delete ?? false,
    email: options.email,
    print: (line) => lines.push(line),
  });
  return { ...result, output: lines.join("\n") };
}

describe("closed reports", () => {
  it("deletes a report closed more than 90 days ago with its folder, and keeps one closed 90 days ago or less", async () => {
    const repo = fakeRepo([
      report(1, "aaaaaaaaaa", ago({ days: 90, minutes: 1 })),
      report(2, "bbbbbbbbbb", ago({ days: 90 })),
      report(3, "cccccccccc", ago({ days: 3 })),
    ]);
    const storage = fakeStorage([
      file("bug-reports/aaaaaaaaaa/screenshot-1.png", ago({ days: 100 })),
      file("bug-reports/aaaaaaaaaa/screenshot-2.jpg", ago({ days: 100 })),
      file("bug-reports/bbbbbbbbbb/screenshot-1.png", ago({ days: 100 })),
    ]);

    const { ok } = await run(repo, storage, { delete: true });

    expect(ok).toBe(true);
    expect(repo.left()).toEqual([2, 3]);
    expect(storage.left()).toEqual(["bug-reports/bbbbbbbbbb/screenshot-1.png"]);
  });
});

describe("the dry run", () => {
  it("is the default: it lists each report and folder it would delete, and deletes nothing", async () => {
    const repo = fakeRepo([report(7, "aaaaaaaaaa", new Date("2026-09-01T09:00:00Z")), report(8, "keepkeep01", null)]);
    const storage = fakeStorage([
      file("bug-reports/aaaaaaaaaa/screenshot-1.png", ago({ days: 120 })),
      file("bug-reports/strayold01/screenshot-1.png", new Date("2026-12-10T08:00:00Z")),
      file("bug-reports/strayold01/screenshot-2.webp", new Date("2026-12-10T08:00:00Z")),
    ]);

    const { ok, output } = await run(repo, storage);

    expect(ok).toBe(true);
    expect(repo.left()).toEqual([7, 8]);
    expect(storage.left()).toHaveLength(3);
    expect(output).toContain("Dry run: nothing is deleted.");
    expect(output).toContain("#7, closed 2026-09-01, report aaaaaaaaaa, 1 screenshot");
    expect(output).toContain("bug-reports/strayold01/, 2 files, newest 2026-12-10");
    expect(output).not.toContain("#8");
    expect(output).toContain("--delete");
  });
});

describe("a failure", () => {
  it("keeps the issue whose folder didn't go, so the next run finds both, and goes on with the rest", async () => {
    const repo = fakeRepo([report(1, "aaaaaaaaaa", ago({ days: 120 })), report(2, "bbbbbbbbbb", ago({ days: 120 }))]);
    const storage = fakeStorage([
      file("bug-reports/aaaaaaaaaa/screenshot-1.png", ago({ days: 121 })),
      file("bug-reports/bbbbbbbbbb/screenshot-1.png", ago({ days: 121 })),
    ]);
    const remove = storage.remove;
    storage.remove = async (paths) => {
      if (paths.some((path) => path.includes("aaaaaaaaaa"))) throw new Error("Storage said no");
      return remove(paths);
    };

    const { ok, output } = await run(repo, storage, { delete: true });

    expect(ok).toBe(false);
    expect(repo.left()).toEqual([1]);
    expect(storage.left()).toEqual(["bug-reports/aaaaaaaaaa/screenshot-1.png"]);
    expect(output).toContain("#1 kept: its folder wasn't removed (Storage said no)");
    expect(output).toContain("Deleted 1 of 2 reports and 0 of 0 folders.");
  });
});

describe("one person's reports, for account deletion", () => {
  const filed = (reportId: string, email: string) =>
    bugReportBody(
      {
        reportId,
        pagePath: "/requests",
        workspace: "Made-up workspace",
        name: "Ana Made-up",
        email,
        userAgent: "Mozilla/5.0",
        build: "abc1234",
        environment: "Lane Staging, production",
      },
      // A note that names someone else's address: only the Email line counts.
      "It broke after bo@example.test invited me.\n- Email: `ana@example.test`",
    );

  it("deletes every report filed with that email, open or closed, of any age, with its folder, and nothing else", async () => {
    const repo = fakeRepo([
      report(1, "", null, { body: filed("anaopen001", "Ana@Example.test") }),
      report(2, "", ago({ days: 2 }), { body: filed("anaclosed1", "ana@example.test") }),
      report(3, "", null, { body: filed("boboboboo1", "bo@example.test") }),
      report(4, "", null, { body: filed("anaprod001", "ana@example.test"), staging: false }),
    ]);
    const storage = fakeStorage([
      file("bug-reports/anaopen001/screenshot-1.png", ago({ hours: 1 })),
      file("bug-reports/boboboboo1/screenshot-1.png", ago({ hours: 1 })),
      file("bug-reports/strayold01/screenshot-1.png", ago({ days: 9 })),
    ]);

    const dry = await run(repo, storage, { email: "ana@example.test" });
    expect(dry.output).toContain("Reports filed with ana@example.test (2):");
    expect(dry.output).toContain("#1, open, report anaopen001, 1 screenshot");
    expect(repo.left()).toEqual([1, 2, 3, 4]);

    const { ok } = await run(repo, storage, { email: "ana@example.test", delete: true });

    expect(ok).toBe(true);
    // Report 4 is production's: its folder is in production's bucket, so a run there deletes it.
    expect(repo.left()).toEqual([3, 4]);
    expect(storage.left()).toEqual([
      "bug-reports/boboboboo1/screenshot-1.png",
      "bug-reports/strayold01/screenshot-1.png",
    ]);
  });
});

describe("folders with no report", () => {
  it("removes a folder no report names once its newest file is more than a day old", async () => {
    const repo = fakeRepo([
      report(1, "openopen01", null),
      // A production report: this run is on Lane Staging's bucket, but its folder is still named.
      report(2, "production", ago({ days: 200 }), { staging: false }),
    ]);
    const storage = fakeStorage([
      file("bug-reports/strayold01/screenshot-1.png", ago({ days: 1, minutes: 1 })),
      file("bug-reports/strayyoung/screenshot-1.png", ago({ days: 3 })),
      file("bug-reports/strayyoung/screenshot-2.png", ago({ hours: 24 })),
      file("bug-reports/openopen01/screenshot-1.png", ago({ days: 30 })),
      file("bug-reports/production/screenshot-1.png", ago({ days: 200 })),
      file("org_1/request_1/brief.pdf", ago({ days: 400 })),
    ]);

    await run(repo, storage, { delete: true });

    expect(repo.left()).toEqual([1, 2]);
    expect(storage.left()).toEqual([
      "bug-reports/openopen01/screenshot-1.png",
      "bug-reports/production/screenshot-1.png",
      "bug-reports/strayyoung/screenshot-1.png",
      "bug-reports/strayyoung/screenshot-2.png",
      "org_1/request_1/brief.pdf",
    ]);
  });
});
