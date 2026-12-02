// `check-zero`, read-only (#410 runbook step 5, the outage's last step; stories 36–37): every table in `public`
// but Better Auth's request counter, and request-attachments, at 0 before anyone signs up. Anything there is a stop that says to roll back and repeat,
// never to delete it by hand.
import { BUCKET } from "../bucket.mts";
import type { Command } from "../command.mts";
import { readOnly, rowCounts, totalRows } from "../database.mts";

// Better Auth's request counter (0055, `rateLimit` in src/lib/auth-server.ts): every /api/auth call writes it, 4.10's
// get-session check included, so it holds rows before check-zero runs. It isn't anyone's data.
const REQUEST_COUNTER = "rate_limit";

export const checkZero: Command = {
  name: "check-zero",
  usage: "check-zero <staging|production|rehearsal> [--folder <lane_rehearsal_… folder>]",
  environments: 1,
  bucket: true,
  async run({ targets: [target], environment, print, logStep, stop }) {
    const tables = await readOnly(target.database, rowCounts);
    const files = (await target.bucket!.list()).length;
    const requestCounter = tables[REQUEST_COUNTER] ?? 0;
    const notEmpty = Object.fromEntries(
      Object.entries(tables).filter(([table, rows]) => rows > 0 && table !== REQUEST_COUNTER),
    );
    const counts = { tables: Object.keys(tables).length, rows: totalRows(notEmpty), files, notEmpty, requestCounter };

    const problems = [
      ...Object.entries(notEmpty).map(([table, count]) => `${table} holds ${count} row(s).`),
      ...(files ? [`${BUCKET} holds ${files} file(s).`] : []),
    ];
    if (problems.length) {
      return stop(
        problems,
        `Check zero: stop. Something is in ${environment} after the emptying. Roll back with restore ${environment}, then repeat the cutover. Never delete rows or files by hand.`,
        { counts, detail: "not empty after the emptying" },
      );
    }
    logStep({ result: "ok", counts });
    if (requestCounter) {
      print(
        `${REQUEST_COUNTER} holds ${requestCounter} row(s): Better Auth's request counter, written by every /api/auth call since the promote, 4.10's check included. It isn't anyone's data, so check-zero leaves it out.`,
      );
    }
    print(
      `Check zero: ok. Every table in public is at 0 rows, Better Auth's request counter aside, and ${BUCKET} holds 0 files. Nothing was changed.`,
    );
    return "ok";
  },
};
