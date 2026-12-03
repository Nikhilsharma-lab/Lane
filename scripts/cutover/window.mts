// When the kit may empty an environment (#410 runbook order: state → export → rehearse → apply → check-writes →
// outage → empty → empty-bucket → promote → check-zero). Emptying can't be undone except from the export, so `empty`
// and `empty-bucket` read the step log first. The window is open for the latest export once that export has passed a
// rehearsal (with its rollback drill) and the last check-writes logged passed against it. Once `empty` has passed
// against it, the window stays open for it until check-zero passes, so a session that broke mid-outage can rerun
// empty and empty-bucket. It closes when check-zero passes (the outage is over) and when a restore has run since the
// export was taken (a rollback: a new export, rehearsal and writes check come before any emptying again, #410 story
// 31). `restore` itself is never gated: a rollback must always be possible.
import type { Environment } from "./environments.mts";
import { latestExport, type FoundExport } from "./exports.mts";
import { readSteps } from "./step-log.mts";

export type Window =
  | Readonly<{ open: true; found: FoundExport }>
  | Readonly<{ open: false; problem: string; found?: FoundExport }>;

export function emptyingWindow(workingFolder: string, environment: Environment): Window {
  const found = latestExport(workingFolder, environment);
  if (!found) {
    return {
      open: false,
      problem: `There is no export of ${environment}. The runbook empties only after export, rehearse, apply and check-writes ${environment} pass.`,
    };
  }
  const steps = readSteps(workingFolder, environment);
  const passed = (step: string) =>
    steps.some((line) => line.step === step && line.result === "ok" && line.export === found.name);
  if (!passed("rehearse")) {
    return {
      open: false,
      found,
      problem: `The latest export of ${environment} (${found.name}) hasn't passed a rehearsal. Run rehearse ${environment}, apply ${environment} and check-writes ${environment} first.`,
    };
  }
  if (steps.some((line) => line.step === "restore" && line.at > found.record.takenAt)) {
    return {
      open: false,
      found,
      problem: `restore ${environment} ran after ${found.name} was taken. After a rollback, export, rehearse, apply and check-writes ${environment} again before emptying.`,
    };
  }
  const emptied = steps.findIndex(
    (line) => line.step === "empty" && line.result === "ok" && line.export === found.name,
  );
  if (emptied >= 0) {
    if (steps.slice(emptied).some((line) => line.step === "check-zero" && line.result === "ok")) {
      return {
        open: false,
        found,
        problem: `check-zero ${environment} passed after the emptying: the outage is over. Emptying again needs a new export: export, rehearse, apply and check-writes ${environment} first.`,
      };
    }
    return { open: true, found };
  }
  const lastCheck = steps.filter((line) => line.step === "check-writes").at(-1);
  if (lastCheck?.result !== "ok" || lastCheck.export !== found.name) {
    return {
      open: false,
      found,
      problem: `The last check-writes ${environment} didn't pass against the latest export (${found.name}). Run check-writes ${environment}; if it stops, export and rehearse again.`,
    };
  }
  return { open: true, found };
}
