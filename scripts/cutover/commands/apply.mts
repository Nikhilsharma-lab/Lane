// `apply`: the next migration the kit knows, one per run, after the environment's latest export has passed a
// rehearsal with that same file (AGENTS.md: a verified export before every migration). Each runs through psql
// -v ON_ERROR_STOP=1 in its own transaction with a lock timeout, so a failure leaves the database as it was.
// - At 0054: 0055 (#410 runbook step 2, story 29), which the Clerk build serving then ignored, after the
//   duplicate-email check (#369). 0055 may stay if a later step stops (#410 story 40).
// - At 0055: 0056 (#516), after the count of profiles that hold an avatar_url, which stops it at anything but 0. Once
//   it has run, the Clerk build can't run on the schema: the Clerk rollback has ended.
// - From 0056: 0057, 0058, 0059, 0060, then 0061 (#544), the first the database lacks. Before 0057 it prints
//   request_attachments' row count (its unique constraint builds an index); before 0060, how many starter metrics it
//   would archive in each workspace, by the migration's own selection; before 0061, that a build before #523 can't
//   pick up a Request once it has run.
// - From 0061: 0062, 0063, then 0064 (#630), the same way. Before 0062 it prints how many Requests its backfill
//   subscribes people on; before 0064, how many saved Where choices are Email, Slack and Off.
// - Then 0065 (#661), the same way, with nothing to print first.
// - Then 0066 (#668), the same way. Before it, it prints how many Guest rows are left, which stop it at anything but
//   0, and that a build before #664 can't run once it has.
// - At 0066, the last it knows, it changes nothing.
import { applyDropAvatarUrl, avatarUrlLine, dropAvatarUrlSha256, hasDroppedAvatarUrl } from "../avatar-url.mts";
import { FailedStep, type Command, type CommandContext } from "../command.mts";
import { readOnly } from "../database.mts";
import { latestExport, type FoundExport } from "../exports.mts";
import {
  applyBetterAuth,
  betterAuthMigrationSha256,
  caseDuplicateLines,
  type CutoverMigration,
  hasBetterAuth,
  presentMigrations,
} from "../migrations.mts";
import {
  applyLaterMigration,
  hasMigration,
  LATER_MIGRATIONS,
  type LaterMigration,
  laterMigrationSha256,
  preCheck,
} from "../prd-and-metrics.mts";
import { readSteps } from "../step-log.mts";

const NOT_APPLIED: Readonly<Record<CutoverMigration, string>> = {
  "0055": "Apply: stop. 0055 didn't run. Nothing was changed.",
  "0056": "Apply: stop. 0056 didn't run. Nothing was changed.",
  "0057": "Apply: stop. 0057 didn't run. Nothing was changed.",
  "0058": "Apply: stop. 0058 didn't run. Nothing was changed.",
  "0059": "Apply: stop. 0059 didn't run. Nothing was changed.",
  "0060": "Apply: stop. 0060 didn't run. Nothing was changed.",
  "0061": "Apply: stop. 0061 didn't run. Nothing was changed.",
  "0062": "Apply: stop. 0062 didn't run. Nothing was changed.",
  "0063": "Apply: stop. 0063 didn't run. Nothing was changed.",
  "0064": "Apply: stop. 0064 didn't run. Nothing was changed.",
  "0065": "Apply: stop. 0065 didn't run. Nothing was changed.",
  "0066": "Apply: stop. 0066 didn't run. Nothing was changed.",
};

/** What every step-log line about a migration holds: which, and its file's SHA256 in this checkout, under its name. */
type MigrationLine = Readonly<{ counts: { migration: CutoverMigration }; sha256: Record<string, string> }>;

const migrationLine = (migration: CutoverMigration, sha256: string): MigrationLine => ({
  counts: { migration },
  sha256: { [migration]: sha256 },
});

/**
 * The latest export, if a rehearsal of it passed and recorded this file's SHA256 for the migration. Otherwise the run
 * stops, changing nothing, and this gives back "stop".
 */
function rehearsedExport(context: CommandContext, line: MigrationLine): FoundExport | "stop" {
  const { workingFolder, environment, stop } = context;
  const { migration } = line.counts;
  const found = latestExport(workingFolder, environment);
  if (!found) {
    return stop(
      [`There is no export of ${environment}. Run export ${environment}, then rehearse ${environment}, first.`],
      NOT_APPLIED[migration],
      { ...line, detail: "no export" },
    );
  }
  const rehearsed = readSteps(workingFolder, environment).some(
    (step) =>
      step.step === "rehearse" &&
      step.result === "ok" &&
      step.export === found.name &&
      step.sha256?.[migration] === line.sha256[migration],
  );
  if (!rehearsed) {
    return stop(
      [
        `The latest export of ${environment} (${found.name}) hasn't passed a rehearsal with this ${migration}. Run rehearse ${environment} first.`,
      ],
      NOT_APPLIED[migration],
      { ...line, export: found.name, detail: "export not rehearsed" },
    );
  }
  return found;
}

async function apply0056(context: CommandContext): Promise<"ok" | "stop"> {
  const {
    targets: [target],
    environment,
    pgpassFile,
    print,
    logStep,
    stop,
  } = context;
  const sha256 = dropAvatarUrlSha256();
  const found = rehearsedExport(context, migrationLine("0056", sha256));
  if (found === "stop") return found;
  const line = { ...migrationLine("0056", sha256), export: found.name };

  print(`Applying 0056 to ${target.label} (rehearsed on ${found.name}).`);
  let outcome;
  try {
    outcome = await applyDropAvatarUrl(target.database, pgpassFile);
  } catch (error) {
    throw new FailedStep((error as Error).message, line);
  }
  if (outcome.outcome === "values held") {
    return stop([avatarUrlLine(outcome.rows)], NOT_APPLIED["0056"], {
      ...line,
      counts: { migration: "0056", avatarUrls: outcome.rows },
      detail: "profiles.avatar_url holds values",
    });
  }
  if (!(await readOnly(target.database, hasDroppedAvatarUrl)))
    throw new FailedStep("psql finished, but profiles still has avatar_url.", line);
  logStep({ ...line, result: "ok", counts: { migration: "0056", avatarUrls: 0 } });
  print(`Apply: ok. ${target.label} is at 0056. Next: state ${environment}.`);
  return "ok";
}

async function apply0055(context: CommandContext, present: readonly string[]): Promise<"ok" | "stop"> {
  const {
    targets: [target],
    environment,
    pgpassFile,
    print,
    logStep,
    stop,
  } = context;
  const sha256 = betterAuthMigrationSha256();
  if (!present.includes("0054")) {
    return stop(
      [`${target.label} isn't at 0054 (latest: ${present.at(-1) ?? "none"}). 0055 comes after 0054 only.`],
      NOT_APPLIED["0055"],
      { ...migrationLine("0055", sha256), detail: "not at 0054" },
    );
  }
  const found = rehearsedExport(context, migrationLine("0055", sha256));
  if (found === "stop") return found;
  const line = { ...migrationLine("0055", sha256), export: found.name };

  print(`Applying 0055 to ${target.label} (rehearsed on ${found.name}).`);
  let outcome;
  try {
    outcome = await applyBetterAuth(target.database, pgpassFile);
  } catch (error) {
    throw new FailedStep((error as Error).message, line);
  }
  if (outcome.outcome === "duplicates") {
    return stop(caseDuplicateLines(outcome.duplicates), NOT_APPLIED["0055"], {
      ...line,
      counts: { migration: "0055", caseDuplicateEmails: outcome.duplicates.length },
      detail: "case-only duplicate emails",
    });
  }
  if (!(await readOnly(target.database, hasBetterAuth)))
    throw new FailedStep("psql finished, but the database doesn't have everything 0055 creates.", line);
  logStep({ ...line, result: "ok", counts: { migration: "0055", alreadyAt0055: false, caseDuplicateEmails: 0 } });
  print(`Apply: ok. ${target.label} is at 0055. Next: check-writes ${environment}.`);
  return "ok";
}

/**
 * One of 0057–0066: its pre-check's lines, then the file. The next run applies the next one. It sits after
 * 0055's and 0056's because runbook.test.ts matches a quoted line to the first kit string it fits, and this pass
 * line fits theirs too.
 */
async function applyLater(context: CommandContext, migration: LaterMigration): Promise<"ok" | "stop"> {
  const {
    targets: [target],
    environment,
    pgpassFile,
    print,
    logStep,
  } = context;
  const sha256 = laterMigrationSha256(migration);
  const found = rehearsedExport(context, migrationLine(migration, sha256));
  if (found === "stop") return found;
  const line = { ...migrationLine(migration, sha256), export: found.name };

  let checked;
  try {
    checked = await preCheck(target.database, migration);
    for (const text of checked.lines) print(text);
    print(`Applying ${migration} to ${target.label} (rehearsed on ${found.name}).`);
    await applyLaterMigration(target.database, pgpassFile, migration);
  } catch (error) {
    throw new FailedStep((error as Error).message, line);
  }
  if (!(await readOnly(target.database, (sql) => hasMigration(sql, migration))))
    throw new FailedStep(`psql finished, but ${target.label} doesn't have what ${migration} adds.`, line);
  logStep({ ...line, result: "ok", counts: { migration, ...checked.counts } });
  const next = migration === LATER_MIGRATIONS.at(-1) ? `state ${environment}` : `apply ${environment}`;
  print(`Apply: ok. ${target.label} is at ${migration}. Next: ${next}.`);
  return "ok";
}

export const apply: Command = {
  name: "apply",
  usage: "apply <staging|production|rehearsal>   (the next migration the kit knows, one per run)",
  environments: 1,
  bucket: false,
  async run(context) {
    const {
      targets: [target],
      logStep,
      print,
    } = context;
    const [at0055, at0056, present] = await readOnly(
      target.database,
      async (read) =>
        [await hasBetterAuth(read), await hasDroppedAvatarUrl(read), await presentMigrations(read)] as const,
    );
    if (at0056) {
      const next = LATER_MIGRATIONS.find((migration) => !present.includes(migration));
      if (next) return applyLater(context, next);
      const last = LATER_MIGRATIONS[LATER_MIGRATIONS.length - 1];
      logStep({
        result: "ok",
        ...migrationLine(last, laterMigrationSha256(last)),
        counts: { migration: last, alreadyAtLast: true },
      });
      print(`${target.label} is already at ${last}. Nothing was changed.`);
      return "ok";
    }
    return at0055 ? apply0056(context) : apply0055(context, present);
  },
};
