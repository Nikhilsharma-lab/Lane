/**
 * The fence test's linter (auth-fences.test.ts). oxlint has no lintText, so each case is written as a file at its path
 * in a temp tree, beside a link to the repo's own oxlint config, and one oxlint run lints them all (#430).
 *
 * That run needs every case first, and the cases live in the test bodies. So the test takes `it` and `expect` from
 * here: `it` keeps each body, and beforeAll runs every body once with `expect` switched off, recording each file
 * lint() is asked for. oxlint then runs once, and the tests run as usual against its answers.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, type Assertion, expect as vitestExpect, it as vitestIt } from "vitest";

/** One oxlint diagnostic, as `oxlint -f json` prints it. */
export type Diagnostic = { code: string; message: string; help: string | null };

const bodies: (() => unknown)[] = [];
let recording = false;
/** Each path's file texts, in the order the bodies asked for them. */
const asked = new Map<string, Set<string>>();
/** oxlint's diagnostics, by path and file text. */
const answers = new Map<string, Diagnostic[]>();
const key = (filePath: string, text: string) => `${filePath}\n${text}`;

/** Vitest's `it`, keeping the body for the recording pass. */
export function it(name: string, body: () => unknown) {
  bodies.push(body);
  vitestIt(name, async () => {
    await body();
  });
}

/** Vitest's `it.each`, keeping a body per row. A row that is an array is spread into the body's arguments. */
it.each = (table: readonly (string | readonly string[])[]) => (name: string, body: (...args: string[]) => unknown) => {
  const rows = table.map((row) => (typeof row === "string" ? [row] : [...row]));
  for (const row of rows) bodies.push(() => body(...row));
  vitestIt.each(rows)(name, async (...row) => {
    await body(...row);
  });
};

// While recording, every assertion is a no-op, so each body runs to its end and asks for every file it lints. It stands
// in for any Assertion: every property and call gives itself back.
const ignored: Assertion = new Proxy(() => ignored, {
  get: (_, property) => (property === "then" ? undefined : ignored),
}) as unknown as Assertion;

/** Vitest's `expect`, which asserts nothing during the recording pass. */
export function expect(actual: unknown, message?: string): Assertion {
  return recording ? ignored : vitestExpect(actual, message);
}

/** oxlint's diagnostics for a file holding `text` at `filePath`. */
export async function lint(filePath: string, text: string): Promise<Diagnostic[]> {
  if (recording) {
    asked.set(filePath, (asked.get(filePath) ?? new Set()).add(text));
    return [];
  }
  const answer = answers.get(key(filePath, text));
  if (!answer) throw new Error(`beforeAll didn't lint this file at ${filePath}:\n${text}`);
  return answer;
}

let tree = "";

beforeAll(async () => {
  recording = true;
  try {
    for (const body of bodies) await body();
  } finally {
    recording = false;
  }
  // Two texts at one path can't share a file, so the n-th text of every path goes in batch n: a tree of its own, with
  // links to the config and the plugin it loads (scripts/lint). Overrides match paths from the config's directory.
  tree = mkdtempSync(join(tmpdir(), "lane-auth-fences-"));
  const files = [...asked].flatMap(([filePath, texts]) =>
    [...texts].map((text, batch) => ({ file: join(String(batch), filePath), filePath, text })),
  );
  for (const batch of new Set(files.map(({ file }) => file.split("/")[0]))) {
    mkdirSync(join(tree, batch));
    symlinkSync(join(process.cwd(), "oxlint.config.mts"), join(tree, batch, "oxlint.config.mts"));
    symlinkSync(join(process.cwd(), "scripts"), join(tree, batch, "scripts"));
  }
  for (const { file, text } of files) {
    mkdirSync(dirname(join(tree, file)), { recursive: true });
    writeFileSync(join(tree, file), text);
  }
  const run = spawnSync(join(process.cwd(), "node_modules/.bin/oxlint"), ["-f", "json"], {
    cwd: tree,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (!run.stdout.trimStart().startsWith("{")) throw new Error(`oxlint didn't report:\n${run.stderr}`);
  const { diagnostics } = JSON.parse(run.stdout) as { diagnostics: (Diagnostic & { filename: string })[] };
  for (const { file, filePath, text } of files)
    answers.set(
      key(filePath, text),
      diagnostics.filter(({ filename }) => filename === file),
    );
});

afterAll(() => {
  if (tree) rmSync(tree, { recursive: true, force: true });
});
