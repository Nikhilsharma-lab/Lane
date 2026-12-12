// #579: prints this checkout's local test database URL, the one Vitest's reset prepares (src/test/test-database.ts),
// from DATABASE_URL or else .env.test, as `vitest.config.ts` reads them. scripts/e2e/ci-specs.sh runs Playwright on it.
//
//   node scripts/e2e/checkout-database.mts
import dotenv from "dotenv";
import { resolveTestDatabase } from "../../src/test/test-database.ts";

dotenv.config({ path: ".env.test", quiet: true });
console.log(resolveTestDatabase(process.env.DATABASE_URL).url);
