// #640 (spec #631, #595 item 11): what the monthly deletion removes, and removing it. Nikhil runs it by hand
// (scripts/bug-reports/delete-reports.mts); there is no cron job and no webhook.
//
// - A report closed more than 60 days ago goes, issue and `bug-reports/<report-id>/` folder, so a monthly run always
//   meets the privacy policy's "within 90 days" (Nikhil, 2026-12-15).
// - A folder no report names goes once its newest file is more than a day old: the screenshots of a report whose
//   filing failed after they uploaded (#638), or of an issue deleted by hand.
// - For account deletion, `email` instead picks every report filed with that address, open or closed, of any age.
//
// The reports repo serves Lane and Lane Staging, and each has its own bucket. A run works on one bucket, so it deletes
// only that environment's reports (Lane Staging's carry `staging`), and a folder counts as named when any report in
// the repo, of either environment, open or closed, names it.

export const REPORTS_REPO = "Nikhilsharma-lab/lane-bug-reports";
export const CLOSED_DAYS = 60;
export const STRAY_HOURS = 24;
const FOLDERS = "bug-reports/";

/** One issue in the reports repo, as the run needs it. */
export type Report = Readonly<{ number: number; open: boolean; closedAt: Date | null; body: string; staging: boolean }>;
export type StoredFile = Readonly<{ path: string; createdAt: Date }>;

export interface ReportsRepo {
  /** Where the reports are, for the terminal. */
  readonly description: string;
  /** Every issue labelled `bug-report`, open and closed. */
  list(): Promise<Report[]>;
  /** Deletes the issue for good. */
  delete(number: number): Promise<void>;
}

export interface ReportStorage {
  /** Where the bucket is, for the terminal: never a key. */
  readonly description: string;
  /** Every object under `bug-reports/`. */
  files(): Promise<StoredFile[]>;
  /** Removes these objects; one already gone is no error. */
  remove(paths: readonly string[]): Promise<void>;
}

/** The report ID on a body's first line (`bugReportBody` in src/lib/bug-report-rules.ts), or null. */
export function reportIdOf(body: string): string | null {
  return /^Report ID: ([a-z0-9]{10})\s*$/.exec(body.split("\n", 1)[0] ?? "")?.[1] ?? null;
}

/** The reporter's address: the body's first Email line, which the list puts before the note's fence. */
export function reporterEmailOf(body: string): string | null {
  return /^- Email: `([^`\n]*)`$/m.exec(body)?.[1]?.trim().toLowerCase() || null;
}

/** The folder an object is in (`bug-reports/<report-id>/…`), or null for an object outside one. */
function folderOf(path: string): string | null {
  if (!path.startsWith(FOLDERS)) return null;
  const id = path.slice(FOLDERS.length).split("/")[0];
  return id && path.length > FOLDERS.length + id.length + 1 ? id : null;
}

const HOUR = 60 * 60_000;
const day = (date: Date) => date.toISOString().slice(0, 10);
const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

type Folder = { paths: string[]; newest: number };
type Planned = Readonly<{ report: Report; reportId: string | null; paths: string[] }>;

export type DeletionRun = Readonly<{ ok: boolean }>;

export async function deleteBugReports({
  repo,
  storage,
  now,
  staging,
  delete: really = false,
  email,
  print,
}: {
  repo: ReportsRepo;
  storage: ReportStorage;
  now: Date;
  /** Whether the bucket is Lane Staging's. */
  staging: boolean;
  /** The real run. Without it nothing is deleted. */
  delete?: boolean;
  email?: string;
  print: (line: string) => void;
}): Promise<DeletionRun> {
  const [reports, files] = await Promise.all([repo.list(), storage.files()]);
  const folders = new Map<string, Folder>();
  for (const { path, createdAt } of files) {
    const id = folderOf(path);
    if (!id) continue;
    const folder = folders.get(id) ?? { paths: [], newest: 0 };
    folder.paths.push(path);
    folder.newest = Math.max(folder.newest, createdAt.getTime());
    folders.set(id, folder);
  }

  const person = email?.trim().toLowerCase();
  const closedBefore = now.getTime() - CLOSED_DAYS * 24 * HOUR;
  const picked = (report: Report) =>
    person
      ? reporterEmailOf(report.body) === person
      : !report.open && report.closedAt !== null && report.closedAt.getTime() < closedBefore;
  const planned: Planned[] = reports
    .filter((report) => report.staging === staging && picked(report))
    .sort((a, b) => a.number - b.number)
    .map((report) => {
      const reportId = reportIdOf(report.body);
      return { report, reportId, paths: (reportId && folders.get(reportId)?.paths) || [] };
    });

  const named = new Set(reports.map((report) => reportIdOf(report.body)));
  const strayBefore = now.getTime() - STRAY_HOURS * HOUR;
  const strays = person
    ? []
    : [...folders.entries()]
        .filter(([id, folder]) => !named.has(id) && folder.newest < strayBefore)
        .sort(([a], [b]) => (a < b ? -1 : 1));

  print(`Reports: ${repo.description}. Screenshots: ${storage.description}.`);
  print(really ? "Deleting for good." : "Dry run: nothing is deleted.");
  print("");
  print(
    person
      ? `Reports filed with ${person} (${planned.length}):`
      : `Reports closed more than ${CLOSED_DAYS} days ago (${planned.length}):`,
  );
  for (const { report, reportId, paths } of planned) {
    const state = report.closedAt && !report.open ? `closed ${day(report.closedAt)}` : "open";
    print(
      `  #${report.number}, ${state}, report ${reportId ?? "with no report ID"}, ${count(paths.length, "screenshot")}`,
    );
  }
  if (!person) {
    print(`Folders no report names, newest file more than a day old (${strays.length}):`);
    for (const [id, folder] of strays)
      print(`  ${FOLDERS}${id}/, ${count(folder.paths.length, "file")}, newest ${day(new Date(folder.newest))}`);
  }
  print("");

  if (!really) {
    print("To delete these, run the same command again with --delete.");
    return { ok: true };
  }

  // The folder first: the issue is what names its folder, so an issue whose folder stays is kept for the next run.
  let reportsDeleted = 0;
  for (const { report, paths } of planned) {
    try {
      if (paths.length) await storage.remove(paths);
    } catch (error) {
      print(`  #${report.number} kept: its folder wasn't removed (${(error as Error).message})`);
      continue;
    }
    try {
      await repo.delete(report.number);
      reportsDeleted++;
    } catch (error) {
      print(`  #${report.number} wasn't deleted (${(error as Error).message}); its folder is gone`);
    }
  }
  let foldersDeleted = 0;
  for (const [id, folder] of strays) {
    try {
      await storage.remove(folder.paths);
      foldersDeleted++;
    } catch (error) {
      print(`  ${FOLDERS}${id}/ wasn't removed (${(error as Error).message})`);
    }
  }
  print(
    `Deleted ${reportsDeleted} of ${count(planned.length, "report")} and ${foldersDeleted} of ${count(strays.length, "folder")}.`,
  );
  return { ok: reportsDeleted === planned.length && foldersDeleted === strays.length };
}
