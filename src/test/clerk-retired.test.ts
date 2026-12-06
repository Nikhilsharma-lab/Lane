import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * #516 (spec #514, increment 7): Clerk is retired. Lane installs, locks and configures nothing of Clerk's, so nobody
 * patches its packages or sets and rotates a key for it. Its lint fence (auth-fences.test.ts) and the error
 * reporter's x-clerk-auth-token redaction stay on purpose.
 */
const read = (path: string) => readFileSync(path, "utf8");

describe("Clerk, retired in increment 7", () => {
  it("has no package in the dependencies", () => {
    const manifest = JSON.parse(read("package.json"));
    const named = [
      ...Object.keys(manifest.dependencies ?? {}),
      ...Object.keys(manifest.devDependencies ?? {}),
      ...Object.keys(manifest.optionalDependencies ?? {}),
      ...Object.keys(manifest.peerDependencies ?? {}),
    ];
    expect(named.filter((name) => name.startsWith("@clerk/"))).toEqual([]);
  });

  it("has no entry in the lockfile", () => {
    expect(read("pnpm-lock.yaml").match(/^.*@clerk\/.*$/gm) ?? []).toEqual([]);
  });

  it("names no CLERK variable in the env example, CI or env validation", () => {
    const workflows = readdirSync(".github/workflows").map((file) => join(".github/workflows", file));
    const naming = [".env.example", "src/lib/env.ts", ...workflows].filter((path) => /CLERK/.test(read(path)));
    expect(naming).toEqual([]);
  });
});
