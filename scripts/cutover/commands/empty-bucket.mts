// `empty-bucket` (#410 runbook step 4, after empty; story 34): every object in request-attachments, at any depth,
// removed in batches: Request files under `<org_id>/` and Bug report screenshots under `bug-reports/<report-id>/`
// (#638), which it counts apart. It reports what's left and is rerun until that's 0. It never deletes the bucket or
// changes its settings. Only inside the window, as empty (window.mts).
import { BUCKET } from "../bucket.mts";
import type { Command } from "../command.mts";
import { BUG_REPORTS_PREFIX, emptyBucket, REMOVE_BATCH } from "../emptying.mts";
import { emptyingWindow } from "../window.mts";

export const emptyBucketCommand: Command = {
  name: "empty-bucket",
  usage:
    "empty-bucket <staging|production|rehearsal> [--folder <lane_rehearsal_… folder>]   (after empty; rerun until it reports 0)",
  environments: 1,
  bucket: true,
  async run({ targets: [target], environment, workingFolder, print, logStep, stop }) {
    const window = emptyingWindow(workingFolder, environment);
    if (!window.open)
      return stop([window.problem], "Empty bucket: stop. Nothing was removed.", {
        ...(window.found ? { export: window.found.name } : {}),
        detail: "outside the window",
      });
    print(`Removing every file in ${target.bucket!.description}, ${REMOVE_BATCH} at a time.`);
    const { found, bugReports, removed, left, failures } = await emptyBucket(target.bucket!);
    print(`Bug report screenshots (${BUG_REPORTS_PREFIX}): ${bugReports} of the ${found} files found.`);
    for (const failure of failures) print(`STOP: ${failure}`);
    print(`Files left in ${BUCKET}: ${left}`);
    const result = left === 0 ? "ok" : "stop";
    logStep({
      result,
      export: window.found.name,
      counts: { found, removed, left },
      ...(left ? { detail: `${left} files left` } : {}),
    });
    print(
      result === "ok"
        ? `Empty bucket: ok. ${BUCKET} holds 0 files; the bucket and its settings are as they were. Next: promote the Better Auth build, then check-zero ${environment}.`
        : `Empty bucket: stop. ${left} files are left. Run empty-bucket ${environment} again until it reports 0.`,
    );
    return result;
  },
};
