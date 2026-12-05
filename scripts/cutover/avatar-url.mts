// 0056 (#516, spec #514): drops profiles.avatar_url, the Clerk-era column nothing has read or written since
// increment 5 (#335 Q2). The kit counts the profiles that hold a value first and stops with that count alone, never
// which rows or what they hold; the file's own guard refuses the same, wherever it runs. Then the file through psql
// in its own transaction with a lock timeout, as 0055. Once it has run, the Clerk build can't run on the schema, so
// the Clerk rollback (`restore`) has ended.
import path from "node:path";
import { readOnly, type Sql } from "./database.mts";
import type { DatabaseTarget } from "./environments.mts";
import { hasBetterAuth, migrationSha256, runMigrationFile } from "./migrations.mts";

export const DROP_AVATAR_URL_MIGRATION = path.resolve(
  import.meta.dirname,
  "../../src/db/migrations/0056_drop_profile_avatar_url.sql",
);

export const dropAvatarUrlSha256 = (): string => migrationSha256(DROP_AVATAR_URL_MIGRATION);

/** Whether the database is at 0056: everything 0055 creates, and no profiles.avatar_url. */
export async function hasDroppedAvatarUrl(sql: Sql): Promise<boolean> {
  const [row] = await sql<{ present: boolean }[]>`
    select exists (select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'profiles' and column_name = 'avatar_url') as present`;
  return !row.present && (await hasBetterAuth(sql));
}

/** How many profiles hold an avatar_url that is neither null nor blank. Never which. */
export async function avatarUrlsHeld(sql: Sql): Promise<number> {
  const [row] = await sql<{ held: number }[]>`
    select count(*)::int as held from public.profiles where btrim(avatar_url) <> ''`;
  return row.held;
}

export const avatarUrlLine = (rows: number): string =>
  `profiles.avatar_url holds a value in ${rows} row(s). 0056 drops the column only when every value is null or blank.`;

export type DropAvatarUrlOutcome =
  | Readonly<{ outcome: "already there" }>
  | Readonly<{ outcome: "applied" }>
  | Readonly<{ outcome: "values held"; rows: number }>;

/**
 * Brings `target`, at 0055, to 0056: nothing if it's already there; a stop, before 0056 runs, while any profile holds
 * an avatar_url; otherwise the file through psql -v ON_ERROR_STOP=1. Throws if psql fails, which rolls it all back.
 */
export async function applyDropAvatarUrl(target: DatabaseTarget, pgpassFile: string): Promise<DropAvatarUrlOutcome> {
  const { alreadyAt0056, held } = await readOnly(target, async (read) => {
    const at0056 = await hasDroppedAvatarUrl(read);
    return { alreadyAt0056: at0056, held: at0056 ? 0 : await avatarUrlsHeld(read) };
  });
  if (alreadyAt0056) return { outcome: "already there" };
  if (held > 0) return { outcome: "values held", rows: held };
  await runMigrationFile(target, pgpassFile, DROP_AVATAR_URL_MIGRATION, "0056");
  return { outcome: "applied" };
}
