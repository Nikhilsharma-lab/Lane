// #662 (spec #660, "The delete script"): the dry run, the typed confirmation and the Storage half, run against a made-up
// database and a made-up bucket. Each test checks what is left in both and what the run printed. The SQL itself is
// tested on a real database in delete-guests-*.test.ts.
import { describe, expect, it } from "vitest";
import { deleteGuests, type GuestDatabase, type AttachmentStorage, type WorkspaceCounts } from "./deletion.mts";

const NOTHING: Omit<WorkspaceCounts, "orgId" | "name"> = {
  guestMembers: 0,
  guestInvitations: 0,
  waiting: 0,
  takenOn: 0,
  released: 0,
  closed: 0,
  followUps: 0,
  attachmentFiles: 0,
  savedViews: 0,
  notificationSettings: 0,
  firstRunProgress: 0,
  subscriptions: 0,
  notifications: 0,
};

const acme: WorkspaceCounts = {
  ...NOTHING,
  orgId: "org_acme",
  name: "Acme",
  guestMembers: 2,
  guestInvitations: 3,
  waiting: 1,
  takenOn: 2,
  released: 1,
  closed: 1,
  followUps: 2,
  attachmentFiles: 3,
  savedViews: 1,
  notificationSettings: 2,
  firstRunProgress: 1,
  subscriptions: 6,
  notifications: 4,
};
const globex: WorkspaceCounts = { ...NOTHING, orgId: "org_globex", name: "Globex", guestInvitations: 1 };

/** A made-up database: what it would delete, until deleteRows runs. `events` records the order things happened in. */
function fakeDatabase(counts: WorkspaceCounts[], paths: string[], events: string[] = []) {
  let held = { counts, paths };
  return {
    description: "made-up database",
    async counts() {
      return held.counts;
    },
    async attachmentPaths() {
      return held.paths;
    },
    async deleteRows() {
      events.push("rows deleted");
      held = { counts: [], paths: [] };
    },
    deleted: () => held.counts.length === 0,
  } satisfies GuestDatabase & Record<string, unknown>;
}

function fakeStorage(paths: string[], events: string[] = []) {
  const held = new Set(paths);
  return {
    description: "made-up request-attachments",
    async remove(remove: readonly string[]) {
      events.push(`removed ${remove.length} files`);
      for (const path of remove) held.delete(path);
    },
    left: () => [...held].sort(),
  } satisfies AttachmentStorage & Record<string, unknown>;
}

async function run(
  database: GuestDatabase,
  storage: AttachmentStorage,
  options: { delete?: boolean; typed?: string } = {},
) {
  const lines: string[] = [];
  const asked: string[] = [];
  const outcome = await deleteGuests({
    environment: "staging",
    database,
    storage,
    delete: options.delete ?? false,
    ask: async (question) => {
      asked.push(question);
      return options.typed ?? "";
    },
    print: (line) => lines.push(line),
  });
  return { outcome, output: lines.join("\n"), asked };
}

const FILES = ["org_acme/r1/a", "org_acme/r1/b", "org_acme/r2/c"];

describe("the dry run", () => {
  it("is the default: it prints each workspace's counts and deletes nothing", async () => {
    const database = fakeDatabase([acme, globex], FILES);
    const storage = fakeStorage([...FILES, "org_acme/kept/d"]);

    const { outcome, output, asked } = await run(database, storage);

    expect(outcome).toBe("done");
    expect(database.deleted()).toBe(false);
    expect(storage.left()).toHaveLength(4);
    expect(asked).toEqual([]);
    expect(output).toContain("Dry run: nothing is deleted.");
    expect(output).toContain(
      [
        "Acme (org_acme):",
        "  Guests: 2",
        "  Guest invitations: 3",
        "  Guest submissions: 1 waiting, 2 taken on, 1 released, 1 Closed",
        "  Follow-ups of them: 2",
        "  Attachment files: 3",
        "  The Guests' personal rows: 1 saved view, 2 notification settings, 1 first-run progress, 6 subscriptions, 4 notifications",
      ].join("\n"),
    );
    expect(output).toContain("Globex (org_globex):\n  Guests: 0\n  Guest invitations: 1\n");
    expect(output).toContain("To delete these, run the same command again with --delete.");
  });
});

describe("--delete", () => {
  it("prints the dry run, asks for the environment's name, and deletes nothing when something else is typed", async () => {
    const database = fakeDatabase([acme], FILES);
    const storage = fakeStorage(FILES);

    const { outcome, output, asked } = await run(database, storage, { delete: true, typed: "production" });

    expect(outcome).toBe("refused");
    expect(asked).toEqual(["Type staging to delete everything above for good: "]);
    expect(output).toContain("Guest submissions: 1 waiting, 2 taken on, 1 released, 1 Closed");
    expect(output).toContain("Nothing was deleted.");
    expect(database.deleted()).toBe(false);
    expect(storage.left()).toEqual(FILES);
  });

  it("once the name is typed, removes the files by their stored paths first, then the rows, and finds nothing left", async () => {
    const events: string[] = [];
    const database = fakeDatabase([acme, globex], FILES, events);
    const storage = fakeStorage([...FILES, "org_acme/kept/d"], events);

    const { outcome, output } = await run(database, storage, { delete: true, typed: " staging\n" });

    expect(outcome).toBe("done");
    expect(events).toEqual(["removed 3 files", "rows deleted"]);
    expect(storage.left()).toEqual(["org_acme/kept/d"]);
    expect(database.deleted()).toBe(true);
    expect(output).toContain("Deleting for good.");
    expect(output).toContain("Deleted. A second run finds nothing.");
  });

  it("deletes no row when the files weren't all removed, so the next run finds the same files", async () => {
    const database = fakeDatabase([acme], FILES);
    const storage = fakeStorage(FILES);
    storage.remove = async () => {
      throw new Error("Storage said no");
    };

    const { outcome, output } = await run(database, storage, { delete: true, typed: "staging" });

    expect(outcome).toBe("failed");
    expect(database.deleted()).toBe(false);
    expect(output).toContain(
      "Stopped: the attachment files weren't removed (Storage said no). No row was deleted; run it again.",
    );
  });

  it("says the rows stay when their transaction failed, after the files went, so a second run finishes", async () => {
    const database = fakeDatabase([acme], FILES);
    database.deleteRows = async () => {
      throw new Error("canceling statement due to lock timeout");
    };
    const storage = fakeStorage(FILES);

    const { outcome, output } = await run(database, storage, { delete: true, typed: "staging" });

    expect(outcome).toBe("failed");
    expect(storage.left()).toEqual([]);
    expect(output).toContain(
      "Stopped: no row was deleted (canceling statement due to lock timeout). The files are gone; run it again to finish.",
    );
  });

  it("says what is left when something appeared while it ran, such as a Guest invited meanwhile", async () => {
    const database = fakeDatabase([acme], FILES);
    database.deleteRows = async () => {
      database.counts = async () => [globex];
    };

    const { outcome, output } = await run(database, fakeStorage(FILES), { delete: true, typed: "staging" });

    expect(outcome).toBe("failed");
    expect(output).toContain(
      "Still left, so run it again:\n\nGlobex (org_globex):\n  Guests: 0\n  Guest invitations: 1",
    );
  });
});

describe("a run with nothing to delete", () => {
  it("says so and asks nothing, with or without --delete", async () => {
    for (const really of [false, true]) {
      const removed: string[] = [];
      const { outcome, output, asked } = await run(fakeDatabase([], []), fakeStorage([], removed), {
        delete: really,
        typed: "staging",
      });

      expect(outcome).toBe("done");
      expect(asked).toEqual([]);
      expect(removed).toEqual([]);
      expect(output).toContain("Nothing to delete: no Guest, Guest invitation or Guest submission is left.");
    }
  });
});
