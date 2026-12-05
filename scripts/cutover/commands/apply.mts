// `apply`: the next migration the kit knows, one per run, after the environment's latest export has passed a
// rehearsal with that same file (AGENTS.md: a verified export before every migration). Each runs through psql
// -v ON_ERROR_STOP=1 in its own transaction with a lock timeout, so a failure leaves the database as it was.
// - At 0054: 0055 (#410 runbook step 2, story 29), which the Clerk build serving then ignored, after the
//   duplicate-email check (#369). 0055 may stay if a later step stops (#410 story 40).
// - At 0055: 0056 (#516), after the count of profiles that hold an avatar_url, which stops it at anything but 0. Once
//   it has run, the Clerk build can't run on the schema: the Clerk rollback has ended.
// - At 0056 it changes nothing.
import { applyDropAvatarUrl, avatarUrlLine, dropAvatarUrlSha256, hasDroppedAvatarUrl } from "../avatar-url.mts";
import { FailedStep, type Command, type CommandContext } from "../command.mts";
import { readOnly } from "../database.mts";
import { latestExport, type FoundExport } from "../exports.mts";
import {
  applyBetterAuth,
  betterAuthMigrationSha256,
  caseDuplicateLines,
  hasBetterAuth,
  presentMigrations,
} from "../migrations.mts";
import { readSteps } from "../step-log.mts";

const NOT_APPLIED = "Apply: stop. 0055 didn't run. Nothing was changed.";
const NOT_APPLIED_0056 = "Apply: stop. 0056 didn't run. Nothing was changed.";

/** The latest export, if a rehearsal of it passed and recorded `migration`'s file with this SHA256. */
function rehearsedExport(
  { workingFolder, environment }: CommandContext,
  migration: string,
  sha256: string,
): { found?: FoundExport; rehearsed: boolean } {
  const found = latestExport(workingFolder, environment);
  if (!found) return { rehearsed: false };
  const rehearsed = readSteps(workingFolder, environment).some(
    (line) =>
      line.step === "rehearse" &&
      line.result === "ok" &&
      line.export === found.name &&
      line.sha256?.[migration] === sha256,
  );
  return { found, rehearsed };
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
  const migration = dropAvatarUrlSha256();
  const line = { counts: { migration: "0056" }, sha256: { "0056": migration } };
  const { found, rehearsed } = rehearsedExport(context, "0056", migration);
  if (!found) {
    return stop(
      [`There is no export of ${environment}. Run export ${environment}, then rehearse ${environment}, first.`],
      NOT_APPLIED_0056,
      { ...line, detail: "no export" },
    );
  }
  if (!rehearsed) {
    return stop(
      [
        `The latest export of ${environment} (${found.name}) hasn't passed a rehearsal with this 0056. Run rehearse ${environment} first.`,
      ],
      NOT_APPLIED_0056,
      { ...line, export: found.name, detail: "export not rehearsed" },
    );
  }

  print(`Applying 0056 to ${target.label} (rehearsed on ${found.name}).`);
  let outcome;
  try {
    outcome = await applyDropAvatarUrl(target.database, pgpassFile);
  } catch (error) {
    throw new FailedStep((error as Error).message, {
      ...line,
      export: found.name,
    });
  }
  if (outcome.outcome === "values held") {
    return stop([avatarUrlLine(outcome.rows)], NOT_APPLIED_0056, {
      export: found.name,
      counts: { migration: "0056", avatarUrls: outcome.rows },
      sha256: { "0056": migration },
      detail: "profiles.avatar_url holds values",
    });
  }
  if (!(await readOnly(target.database, hasDroppedAvatarUrl)))
    throw new FailedStep("psql finished, but profiles still has avatar_url.", {
      ...line,
      export: found.name,
    });
  logStep({
    result: "ok",
    export: found.name,
    counts: { migration: "0056", avatarUrls: 0 },
    sha256: { "0056": migration },
  });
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
  const migration = betterAuthMigrationSha256();
  if (!present.includes("0054")) {
    return stop(
      [`${target.label} isn't at 0054 (latest: ${present.at(-1) ?? "none"}). 0055 comes after 0054 only.`],
      NOT_APPLIED,
      { detail: "not at 0054", sha256: { "0055": migration } },
    );
  }
  const { found, rehearsed } = rehearsedExport(context, "0055", migration);
  if (!found) {
    return stop(
      [`There is no export of ${environment}. Run export ${environment}, then rehearse ${environment}, first.`],
      NOT_APPLIED,
      { detail: "no export", sha256: { "0055": migration } },
    );
  }
  if (!rehearsed) {
    return stop(
      [
        `The latest export of ${environment} (${found.name}) hasn't passed a rehearsal with this 0055. Run rehearse ${environment} first.`,
      ],
      NOT_APPLIED,
      { detail: "export not rehearsed", sha256: { "0055": migration } },
    );
  }

  print(`Applying 0055 to ${target.label} (rehearsed on ${found.name}).`);
  const failed = { counts: { migration: "0055" }, sha256: { "0055": migration }, export: found.name };
  let outcome;
  try {
    outcome = await applyBetterAuth(target.database, pgpassFile);
  } catch (error) {
    throw new FailedStep((error as Error).message, failed);
  }
  if (outcome.outcome === "duplicates") {
    return stop(caseDuplicateLines(outcome.duplicates), NOT_APPLIED, {
      detail: "case-only duplicate emails",
      sha256: { "0055": migration },
      counts: { caseDuplicateEmails: outcome.duplicates.length },
    });
  }
  if (!(await readOnly(target.database, hasBetterAuth)))
    throw new FailedStep("psql finished, but the database doesn't have everything 0055 creates.", failed);
  logStep({
    result: "ok",
    export: found.name,
    counts: { migration: "0055", alreadyAt0055: false, caseDuplicateEmails: 0 },
    sha256: { "0055": migration },
  });
  print(`Apply: ok. ${target.label} is at 0055. Next: check-writes ${environment}.`);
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
      logStep({
        result: "ok",
        counts: { migration: "0056", alreadyAt0056: true },
        sha256: { "0056": dropAvatarUrlSha256() },
      });
      print(`${target.label} is already at 0056. Nothing was changed.`);
      return "ok";
    }
    return at0055 ? apply0056(context) : apply0055(context, present);
  },
};
