// What the kit's state prints on its "Missing:" line, for tests that read it. The kit probes every migration in
// SIGNS, so a database at a given migration is missing each one SIGNS lists after it, however many come later.
import { SIGNS } from "./migrations.mts";

/** The migrations after `latest`, as the "Missing:" line lists them: comma-separated, or "none". */
export function missingAfter(latest: string): string {
  const missing = Object.keys(SIGNS).filter((migration) => migration > latest);
  return missing.length ? missing.join(", ") : "none";
}

/** The list on the kit's "Missing:" line, without the note in brackets after it. */
export const missingOf = (stdout: string): string | undefined => /^Missing: (.*) \(/m.exec(stdout)?.[1];
