// The cutover kit's test setup (#412), for its exports: a gpg home of the test file's own, and ways to open, change
// and seal an export as Nikhil could by hand without the kit. Moved from test-kit.ts (#540).
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/** A passphrase made up for the tests. It must never be printed, logged or passed as an argument. */
export const MADE_UP_PASSPHRASE = "made-up-export-passphrase-412";

export type Gnupg = Readonly<{
  /** For runKit: a gpg home of its own, and the file standing in for Nikhil typing the passphrase. */
  env: Readonly<Record<string, string>>;
  /** Runs gpg as Nikhil could by hand, in the same home and with the same passphrase. */
  gpg: (args: string[]) => Buffer;
  close: () => void;
}>;

/**
 * A gpg home for one test file, so the tests never touch Nikhil's own keyring or agent, and a passphrase file that
 * stands in for gpg asking him (LANE_CUTOVER_PASSPHRASE_FILE). `close` stops its agent and deletes both.
 */
export function makeGnupg(): Gnupg {
  const home = mkdtempSync(path.join(tmpdir(), "lane-gnupg-"));
  const passphraseFile = path.join(home, "passphrase");
  writeFileSync(passphraseFile, MADE_UP_PASSPHRASE, { mode: 0o600 });
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: process.env.NODE_ENV, GNUPGHOME: home };
  return {
    env: { GNUPGHOME: home, LANE_CUTOVER_PASSPHRASE_FILE: passphraseFile },
    gpg: (args) =>
      execFileSync(
        "gpg",
        ["--batch", "--pinentry-mode", "loopback", "--passphrase-file", passphraseFile, "--no-symkey-cache", ...args],
        {
          env,
          stdio: ["ignore", "pipe", "pipe"],
          maxBuffer: 1 << 28,
        },
      ),
    close: () => {
      try {
        execFileSync("gpgconf", ["--kill", "gpg-agent"], { env, stdio: "ignore" });
      } catch {}
      rmSync(home, { recursive: true, force: true });
    },
  };
}

/** The only export in a working folder's environment folder, with what's in it. */
export function onlyExport(dir: string, environment: string): { folder: string; name: string; entries: string[] } {
  const names = readdirSync(path.join(dir, environment)).filter((entry) => entry !== "steps.log");
  if (names.length !== 1) throw new Error(`Expected one export for ${environment}, found ${names.length}.`);
  const folder = path.join(dir, environment, names[0]);
  return { folder, name: names[0], entries: readdirSync(folder).sort() };
}

const tarEnv = () => ({ PATH: process.env.PATH, NODE_ENV: process.env.NODE_ENV, COPYFILE_DISABLE: "1" });

/** Decrypts an export's archive and unpacks it with gpg and tar, as Nikhil could by hand without the kit. */
export function openExport(exportFolder: string, gnupg: Gnupg): string {
  const opened = mkdtempSync(path.join(tmpdir(), "lane-opened-export-"));
  const archive = readdirSync(exportFolder).find((entry) => entry.endsWith(".tar.gpg"))!;
  writeFileSync(path.join(opened, "archive.tar"), gnupg.gpg(["--decrypt", path.join(exportFolder, archive)]));
  mkdirSync(path.join(opened, "archive"));
  execFileSync("tar", ["-xf", path.join(opened, "archive.tar"), "-C", path.join(opened, "archive")], { env: tarEnv() });
  rmSync(path.join(opened, "archive.tar"));
  return path.join(opened, "archive");
}

/**
 * Packs a folder `openExport` gave (and a test changed) back into the export, as if the kit had exported it so:
 * tar, gpg, and the manifest beside the archive rewritten from the one inside, with the new archive's SHA256.
 */
export function sealExport(exportFolder: string, opened: string, gnupg: Gnupg): void {
  const archiveName = readdirSync(exportFolder).find((entry) => entry.endsWith(".tar.gpg"))!;
  const archive = path.join(exportFolder, archiveName);
  const inside = JSON.parse(readFileSync(path.join(opened, "manifest.json"), "utf8"));
  const beside = JSON.parse(readFileSync(path.join(exportFolder, "manifest.json"), "utf8"));
  const tar = path.join(path.dirname(opened), "archive.tar");
  execFileSync("tar", ["--format=ustar", "-cf", tar, "-C", opened, ...readdirSync(opened).sort()], { env: tarEnv() });
  rmSync(archive);
  gnupg.gpg(["--symmetric", "--cipher-algo", "AES256", "--output", archive, tar]);
  rmSync(path.dirname(opened), { recursive: true, force: true });
  const bytes = readFileSync(archive);
  writeFileSync(
    path.join(exportFolder, "manifest.json"),
    JSON.stringify({ ...inside, archive: { ...beside.archive, sha256: sha256(bytes), bytes: bytes.length } }, null, 2),
  );
}

/** The SHA256 of some bytes, as `shasum -a 256` gives it. */
export function sha256(bytes: string | Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}
