// `restore`, the rollback (#410 "Rollback", stories 63–66): the environment's latest export put back. It opens the
// export (archive SHA256, decrypt, manifest inside == beside, dump SHA256) before touching anything, then empties
// every public table (Better Auth's included, so no password hash or session from after the cutover survives) and
// every object, restores the export's rows into the schema as it stands (0055 stays, #335 Q2), re-uploads every file
// under its path and content type, and checks every count and checksum against the manifest. Safe to rerun: each run
// starts by emptying. It refuses a database at 0056 before reading the export (#516): the Clerk rollback ended there.
import { readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { dropAvatarUrlSha256, hasDroppedAvatarUrl } from "../avatar-url.mts";
import type { Command } from "../command.mts";
import { readOnly } from "../database.mts";
import { latestExport, MANIFEST, rowsPerTable } from "../exports.mts";
import { openArchive, rollBack } from "../rollback.mts";

const NOTHING_RESTORED = "Restore: stop. Nothing was emptied or restored.";

export const restore: Command = {
  name: "restore",
  usage:
    "restore <staging|production|rehearsal> [--folder <lane_rehearsal_… folder>]   (the rollback: empties it and restores its latest export)",
  environments: 1,
  bucket: true,
  async run({
    targets: [target],
    environment,
    workingFolder,
    pgpassFile,
    privateFolder,
    atExit,
    print,
    logStep,
    stop,
  }) {
    // #516: the Clerk build can't run on a schema without profiles.avatar_url, so the rollback ended with 0056.
    if (await readOnly(target.database, hasDroppedAvatarUrl)) {
      return stop(
        [
          `${target.label} is at 0056, and the Clerk rollback ended with 0056: the Clerk build can't run on this schema. Fix forward.`,
        ],
        NOTHING_RESTORED,
        { detail: "at 0056", sha256: { "0056": dropAvatarUrlSha256() } },
      );
    }
    const found = latestExport(workingFolder, environment);
    if (!found)
      return stop([`There is no export of ${environment} to restore.`], NOTHING_RESTORED, { detail: "no export" });
    print(
      `Restoring ${found.name}, taken ${found.record.takenAt}, into ${target.label}. Everything ${target.label} holds now is emptied first.`,
    );

    const workspace = path.join(privateFolder, "restore");
    const removeWorkspace = () => rmSync(workspace, { recursive: true, force: true });
    atExit(removeWorkspace);
    try {
      const opened = path.join(workspace, "archive");
      print("Decrypting. gpg asks for the export's passphrase.");
      const broken = await openArchive(found, opened);
      if (broken.length)
        return stop(broken, NOTHING_RESTORED, {
          export: found.name,
          detail: "the export isn't the one its manifest describes",
        });

      const manifest = JSON.parse(readFileSync(path.join(opened, MANIFEST), "utf8"));
      const problems = await rollBack({ target, manifest, opened, pgpassFile, print });
      if (problems.length) {
        return stop(
          problems,
          `Restore: stop. ${target.label} doesn't match ${found.name} yet. Run restore ${environment} again.`,
          {
            export: found.name,
            detail: `${problems.length} difference(s) from the export after restoring`,
          },
        );
      }
      const { record } = found;
      logStep({
        result: "ok",
        export: found.name,
        counts: { tables: rowsPerTable(record.tables), files: record.files.length },
        sha256: { archive: record.archive.sha256, dump: record.dump.sha256 },
      });
      print(
        `Restore: ok. ${target.label} holds exactly what ${found.name} holds: every table's rows and newest timestamps, and every file's SHA256 and content type, matched the manifest. Tables the export doesn't have are empty.`,
      );
      return "ok";
    } finally {
      removeWorkspace();
    }
  },
};
