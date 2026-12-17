// #662 (spec #660, "The delete script"): deleting today's Guests and everything they filed. Nikhil runs it by hand,
// once per environment (scripts/guests/delete-guests.mts); what it deletes is scripts/guests/delete-guests.sql.

/** What a run would delete in one workspace. */
export type WorkspaceCounts = Readonly<{
  orgId: string;
  name: string;
  guestMembers: number;
  guestInvitations: number;
  /** Guest submissions, by state. */
  waiting: number;
  takenOn: number;
  released: number;
  closed: number;
  /** Follow-ups of Guest submissions, the whole chain. */
  followUps: number;
  /** Attachment files on those Requests. */
  attachmentFiles: number;
  /** The Guests' personal rows in the workspace. */
  savedViews: number;
  notificationSettings: number;
  firstRunProgress: number;
  subscriptions: number;
  notifications: number;
}>;

export interface GuestDatabase {
  /** Which database, for the terminal: never a password. */
  readonly description: string;
  /** What a run would delete, per workspace, for every workspace with something to delete. */
  counts(): Promise<WorkspaceCounts[]>;
  /** The stored path of every attachment file on a Guest submission or a Follow-up of one. */
  attachmentPaths(): Promise<string[]>;
  /** Runs the deletion SQL: one transaction, all or nothing. */
  deleteRows(): Promise<void>;
}

export interface AttachmentStorage {
  /** Where the bucket is, for the terminal: never a key. */
  readonly description: string;
  /** Removes these objects; one already gone is no error. */
  remove(paths: readonly string[]): Promise<void>;
}

/** How a run ended: `refused` when the typed name wasn't the environment's, and nothing was touched. */
export type Outcome = "done" | "refused" | "failed";

const count = (n: number, noun: string, plural = `${noun}s`) => `${n} ${n === 1 ? noun : plural}`;

function workspaceLines(counts: WorkspaceCounts): string[] {
  const personal = [
    count(counts.savedViews, "saved view"),
    count(counts.notificationSettings, "notification setting"),
    count(counts.firstRunProgress, "first-run progress", "first-run progress"),
    count(counts.subscriptions, "subscription"),
    count(counts.notifications, "notification"),
  ];
  return [
    `${counts.name} (${counts.orgId}):`,
    `  Guests: ${counts.guestMembers}`,
    `  Guest invitations: ${counts.guestInvitations}`,
    `  Guest submissions: ${counts.waiting} waiting, ${counts.takenOn} taken on, ${counts.released} released, ${counts.closed} Closed`,
    `  Follow-ups of them: ${counts.followUps}`,
    `  Attachment files: ${counts.attachmentFiles}`,
    `  The Guests' personal rows: ${personal.join(", ")}`,
  ];
}

export async function deleteGuests({
  environment,
  database,
  storage,
  delete: really = false,
  ask,
  print,
}: {
  /** The environment's name, which `--delete` asks Nikhil to type. */
  environment: string;
  database: GuestDatabase;
  storage: AttachmentStorage;
  /** The real run. Without it nothing is deleted. */
  delete?: boolean;
  /** Asks a question on the terminal and answers what was typed. */
  ask: (question: string) => Promise<string>;
  print: (line: string) => void;
}): Promise<Outcome> {
  print(`Database: ${database.description}. Files: ${storage.description}.`);
  print("Dry run: nothing is deleted.");
  for (const workspace of await database.counts()) {
    print("");
    for (const line of workspaceLines(workspace)) print(line);
  }
  print("");
  if (!really) {
    print("To delete these, run the same command again with --delete.");
    return "done";
  }

  const typed = await ask(`Type ${environment} to delete everything above for good: `);
  if (typed.trim() !== environment) {
    print("Nothing was deleted.");
    return "refused";
  }
  print("Deleting for good.");
  // The files first, by the paths the rows store: once the rows go, nothing names the files.
  await storage.remove(await database.attachmentPaths());
  await database.deleteRows();
  print("Deleted. A second run finds nothing.");
  return "done";
}
