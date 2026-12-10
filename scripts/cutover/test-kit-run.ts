// The cutover kit's test setup (#411), its runs: a scratch folder standing in for the bucket, a working folder for
// the step log, and a way to run the kit as the runbook does, with a stand-in clipboard. Moved from test-kit.ts (#540).
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const KIT = path.resolve(__dirname, "kit.mts");

/** A working folder for the kit (its step logs and owner-only secret file), removed afterwards. */
export function makeWorkingFolder(): string {
  return mkdtempSync(path.join(tmpdir(), "lane-cutover-kit-"));
}

/** Puts a file in the stand-in bucket folder, with its content type when one is given. */
export function putFile(folder: string, objectPath: string, bytes: string | Buffer, contentType?: string): void {
  const file = path.join(folder, objectPath);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, bytes);
  if (contentType) {
    const typesFile = path.join(folder, ".content-types.json");
    let types: Record<string, string> = {};
    try {
      types = JSON.parse(readFileSync(typesFile, "utf8"));
    } catch {}
    writeFileSync(typesFile, JSON.stringify({ ...types, [objectPath]: contentType }));
  }
}

/** Every file under a folder with its size and modification time, to show nothing in it changed. */
export function snapshotFolder(folder: string): Record<string, string> {
  const files: Record<string, string> = {};
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else {
        const stat = statSync(full);
        files[path.relative(folder, full)] = `${stat.size}:${stat.mtimeMs}:${readFileSync(full, "base64")}`;
      }
    }
  };
  walk(folder);
  return files;
}

export type KitRun = Readonly<{ code: number | null; stdout: string; stderr: string; clipboard: string }>;

/**
 * Runs `node scripts/cutover/kit.mts <args> --dir <dir>` as the runbook does. Each time the kit asks for something
 * to be copied, the next value goes on the stand-in clipboard and Enter is pressed. When the values run out, the
 * kit's input is closed. `clipboard` is what the stand-in clipboard holds once the kit has exited. `atPrompt` runs
 * as each prompt appears (0 for the first); returning "terminate" stops the kit with SIGTERM instead of answering.
 * `killWhen` kills the kit outright (SIGKILL, so nothing of its own cleans up) once its stdout matches.
 */
export function runKit(
  args: string[],
  options: {
    dir: string;
    clipboard?: string[];
    atPrompt?: (index: number) => "terminate" | void;
    killWhen?: RegExp;
    env?: Readonly<Record<string, string>>;
  },
): Promise<KitRun> {
  const clipboardDir = mkdtempSync(path.join(tmpdir(), "lane-cutover-clipboard-"));
  const clipboardFile = path.join(clipboardDir, "clipboard");
  writeFileSync(clipboardFile, "");
  const queue = [...(options.clipboard ?? [])];
  const child: ChildProcessWithoutNullStreams = spawn(process.execPath, [KIT, ...args, "--dir", options.dir], {
    cwd: path.resolve(__dirname, "../.."),
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      NODE_ENV: process.env.NODE_ENV,
      ...options.env,
      LANE_CUTOVER_CLIPBOARD: clipboardFile,
    },
    stdio: ["pipe", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  let prompts = 0;
  child.stdout.on("data", (chunk) => {
    stdout += chunk;
    if (options.killWhen?.test(stdout)) child.kill("SIGKILL");
  });
  child.stderr.on("data", (chunk) => {
    stderr += chunk;
    const asked = stderr.match(/press Enter/g)?.length ?? 0;
    while (prompts < asked) {
      const index = prompts++;
      if (options.atPrompt?.(index) === "terminate") {
        child.kill("SIGTERM");
        return;
      }
      const next = queue.shift();
      if (next === undefined) child.stdin.end();
      else {
        writeFileSync(clipboardFile, next);
        child.stdin.write("\n");
      }
    }
  });
  child.stdin.on("error", () => {});
  return new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code) => {
      const clipboard = readFileSync(clipboardFile, "utf8");
      rmSync(clipboardDir, { recursive: true, force: true });
      resolve({ code, stdout, stderr, clipboard });
    });
  });
}

/** Every line of a target's step log, parsed. */
export function stepLog(dir: string, environment: string): Record<string, unknown>[] {
  try {
    return readFileSync(path.join(dir, environment, "steps.log"), "utf8")
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}
