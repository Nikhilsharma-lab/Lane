// #662: the Guest deletion's two outside ends. The database through the cutover kit's Postgres connection, and the
// attachment files through Lane's server env, the Supabase project's URL and secret key.
import { readFileSync } from "node:fs";
import path from "node:path";
import type { Sql } from "../cutover/database.mts";

/** The deletion itself: one plain SQL file, which the test setup also loads before the Guest-only schema goes. */
export const DELETION_SQL = path.join(import.meta.dirname, "delete-guests.sql");

export function postgresGuests(sql: Sql) {
  return {
    async deleteRows() {
      try {
        await sql.unsafe(readFileSync(DELETION_SQL, "utf8"));
      } catch (error) {
        // An error leaves the file's transaction open and failed; nothing it did is kept.
        await sql.unsafe("rollback").catch(() => {});
        throw error;
      }
    },
  };
}
