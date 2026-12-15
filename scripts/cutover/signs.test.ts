// Every migration from 0034 on needs a sign in SIGNS, or the release kit can't tell whether a database has it:
// `state` wouldn't list it as missing and `apply` would never be checked against it (#620 retro: 0062 shipped
// without one). Migrations that change only rows leave nothing to probe and are listed in ROWS_ONLY instead.
import { readdirSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { ROWS_ONLY, SIGNS } from "./migrations.mts";

const MIGRATIONS = path.resolve(__dirname, "../../src/db/migrations");
const FIRST_SIGNED = "0034";

const numbers = readdirSync(MIGRATIONS)
  .filter((file) => /^\d{4}_.*\.sql$/.test(file))
  .map((file) => file.slice(0, 4))
  .filter((migration) => migration >= FIRST_SIGNED);

it.each(numbers)("migration %s has a sign in SIGNS, or is listed in ROWS_ONLY", (migration) => {
  expect(migration in SIGNS || ROWS_ONLY.includes(migration)).toBe(true);
});

it("SIGNS and ROWS_ONLY name only migrations that exist", () => {
  expect([...Object.keys(SIGNS), ...ROWS_ONLY].filter((migration) => !numbers.includes(migration))).toEqual([]);
});
