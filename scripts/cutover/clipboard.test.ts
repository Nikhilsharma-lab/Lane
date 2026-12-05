// What the kit says about a clipboard it refuses (the 2026-12-04 cutover's retro): enough to see what was copied
// instead (the scheme, or the text before the first ':' or space, at most 40 characters), and never any part of a
// password or key: nothing after "://", and nothing of a word that runs on with no ':' or space.
import { PassThrough } from "node:stream";
import { describe, expect, it } from "vitest";
import { databaseTarget, localServer, Refusal, storageKey } from "./environments.mts";
import { SecretSession } from "./secrets.mts";

const STAGING = "jznepeqghjixcrpuddym";
const SECRET = "made-up-hosted-password-411";

function refusal(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(Refusal);
    return (error as Error).message;
  }
  throw new Error("expected a refusal");
}

describe("a refused connection string says what the clipboard starts with", () => {
  it.each([
    [
      "the session pooler string without its scheme",
      `postgres.${STAGING}:${SECRET}@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres`,
      `It starts with "postgres.${STAGING}:": add postgresql:// in front.`,
    ],
    [
      "a shell command",
      "bash /Users/nikhilsharma/Documents/Work/lane-build-notes/inc6/wizards/5-cutover-window.sh staging",
      'It looks like a shell command (starts with "bash ").',
    ],
    [
      "a command with a pnpm prefix",
      "pnpm exec node scripts/cutover/kit.mts state staging",
      'It looks like a shell command (starts with "pnpm ").',
    ],
    ["another scheme", `https://postgres:${SECRET}@example.com/x`, 'It starts with "https://".'],
    ["an empty clipboard", "  \n", "It's empty: copy it after this prompt appears."],
    ["some other text", "Session pooler settings", 'It starts with "Session ".'],
    ["one long word", SECRET, "It doesn't start with a scheme such as postgresql://, and the kit prints none of it."],
  ])("%s", (_label, clipboard, hint) => {
    const message = refusal(() => databaseTarget("staging", clipboard));
    expect(message).toContain(hint);
    expect(message).toMatch(/Nothing was done\.$/);
    expect(message).not.toContain(SECRET);
  });

  it("never prints what follows the scheme, however short", () => {
    const message = refusal(() => databaseTarget("staging", "mysql://root:pw123456@localhost/db"));
    expect(message).toContain('It starts with "mysql://".');
    expect(message).not.toMatch(/root|pw123456|localhost/);
  });

  it("prints at most 40 characters before the first ':' or space", () => {
    const long = `${"a".repeat(41)}:${SECRET}`;
    const message = refusal(() => databaseTarget("staging", long));
    expect(message).not.toContain("a".repeat(41));
    expect(message).toContain("the kit prints none of it");
  });

  it("says the same for the local Postgres server a rehearsal asks for", () => {
    expect(refusal(() => localServer("cd /tmp && psql"))).toContain(
      'It looks like a shell command (starts with "cd ").',
    );
  });
});

describe("a refused storage key says what the clipboard starts with", () => {
  it.each([
    ["the publishable key", "sb_publishable_made_up_411", 'It starts with "sb_publishable_".', "made_up_411"],
    [
      "a shell command",
      "bash 3-vercel-env.sh staging",
      'It looks like a shell command (starts with "bash ").',
      "3-vercel",
    ],
    ["an empty clipboard", "", "It's empty: copy it after this prompt appears.", "\u0000"],
    ["an opaque word", SECRET, "the kit prints none of it", SECRET],
  ])("%s", (_label, clipboard, hint, hidden) => {
    const message = refusal(() => storageKey("staging", clipboard));
    expect(message).toContain(hint);
    expect(message).not.toContain(hidden);
  });
});

describe("asking for a secret", () => {
  it("tells Nikhil to copy it now, since copying a command from Claude replaces it", async () => {
    const input = new PassThrough();
    const prompts: string[] = [];
    const session = new SecretSession(
      "/nonexistent-lane-cutover-folder",
      { paste: () => `postgresql://postgres.${STAGING}:${SECRET}@host:5432/postgres`, clear: () => {} },
      input,
      (text) => prompts.push(text),
    );
    const answer = session.ask("Lane Staging's session pooler connection string");
    input.write("\n");
    await answer;
    session.close();
    expect(prompts).toEqual([
      "Copy Lane Staging's session pooler connection string to the clipboard, then press Enter. Copy it now; copying a command from Claude replaces it.\n",
    ]);
  });
});
