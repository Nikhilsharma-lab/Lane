import { test } from "node:test";
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { auditFixture, cleanBridge, cleanFoundation, cleanTheme, themeFixture } from "./token-contract-fixture.mjs";

test("a clean one-theme-file repo passes", () => {
  const result = auditFixture();
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings, []);
});

test("visual literals outside the theme file fail, including the retired token files", () => {
  for (const [file, css] of [
    ["src/components/row.module.css", ".row { color: #fff; }"],
    ["src/styles/supabase-tokens.css", ":root { --sb-foreground: oklch(0.1 0 0); }"],
    ["src/styles/lane-arc-theme.css", ":root { --overlay: color-mix(in oklab, var(--background) 80%, transparent); }"],
  ]) {
    const { errors } = auditFixture({ [file]: css });
    assert.ok(errors.length, file);
    assert.ok(
      errors.every((error) => error.startsWith(file)),
      errors.join("\n"),
    );
    assert.ok(
      errors.some((error) => error.includes(css.match(/: (.+?);/)[1])),
      errors.join("\n"),
    );
  }
});

test("the theme file must keep its Lane additions marker", () => {
  const { errors } = auditFixture({ "src/styles/theme.css": cleanTheme.replace("/* Lane additions */", "") });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /^src\/styles\/theme\.css .*Lane additions/);
});

test("Lane additions never reuse a name the tweakcn half defines, including its @theme inline keys", () => {
  for (const [line, name] of [
    ["--radius-sm: calc(var(--radius) * 2 / 3);", "--radius-sm"],
    ["--background: oklch(0.99 0 0);", "--background"],
    ["--color-background: var(--hairline);", "--color-background"],
  ]) {
    const theme = cleanTheme
      .replace("--duration-standard: 200ms;", `--duration-standard: 200ms; ${line}`)
      .replace("--hairline: oklch(1 0 0 / .075);", `--hairline: oklch(1 0 0 / .075); ${line}`);
    const { errors } = auditFixture({ "src/styles/theme.css": theme });
    assert.ok(errors.length >= 1, `${name}\n${errors.join("\n")}`);
    assert.ok(
      errors.every(
        (error) => error.startsWith("src/styles/theme.css:") && error.includes(name) && /tweakcn/.test(error),
      ),
      errors.join("\n"),
    );
  }
});

test("the bridge holds only renames of names the theme file defines", () => {
  for (const line of [
    "--accent: #0562ef;",
    "--radius-surface: calc(var(--radius) * 2);",
    "--border: color-mix(in oklab, var(--foreground) 8%, transparent);",
    "--border: transparent;",
    "--radius-surface: 0;",
    "--accent: var(--accent-ink, #0562ef);",
    "--accent: var(--brand-ink);",
  ]) {
    const { errors } = auditFixture({
      "src/styles/theme-bridge.css": cleanBridge.replace(
        "--accent: var(--accent-ink);",
        `--accent: var(--accent-ink); ${line}`,
      ),
    });
    assert.equal(errors.length, 1, `${line}\n${errors.join("\n")}`);
    assert.match(errors[0], /^src\/styles\/theme-bridge\.css:1 /);
  }
  for (const selector of [".dark", ':root[data-theme="dark"]', "@media (prefers-color-scheme: dark) { :root"]) {
    const { errors } = auditFixture({
      "src/styles/theme-bridge.css": `${cleanBridge}${selector} { --accent: var(--accent-ink); }${selector.startsWith("@") ? " }" : ""}\n`,
    });
    assert.equal(errors.length, 1, `${selector}\n${errors.join("\n")}`);
    assert.match(errors[0], /mode/);
  }
});

test("every Arc foundation name is defined by the theme file or the bridge", () => {
  const foundation = `${cleanFoundation}:root[data-theme="dark"][data-accent="blue"] { --control-on: #3b82f6; }\n`;
  const { errors } = auditFixture({ "src/components/arc/foundation.css": foundation });
  assert.equal(errors.length, 1, errors.join("\n"));
  assert.match(errors[0], /^src\/components\/arc\/foundation\.css:3 --control-on /);
  // Arc's per-slot icon variable carries no value of its own.
  assert.deepEqual(
    auditFixture({
      "src/components/arc/foundation.css": `${cleanFoundation}:where([data-icon-size="xs"]) { --icon-size: var(--accent); }\n`,
    }).errors,
    [],
  );
});

test("Lane additions colours need both a light and a dark value", () => {
  const lightOnly = cleanTheme.replace(
    "--duration-standard: 200ms;",
    "--duration-standard: 200ms; --success: oklch(0.6 0.15 150);",
  );
  const lightErrors = auditFixture({ "src/styles/theme.css": lightOnly }).errors;
  assert.equal(lightErrors.length, 1, lightErrors.join("\n"));
  assert.match(lightErrors[0], /^src\/styles\/theme\.css:8 --success .*dark/);
  const darkOnly = cleanTheme.replace(
    "--hairline: oklch(1 0 0 / .075);",
    "--hairline: oklch(1 0 0 / .075); --project-slate: #64748b;",
  );
  const darkErrors = auditFixture({ "src/styles/theme.css": darkOnly }).errors;
  assert.equal(darkErrors.length, 1, darkErrors.join("\n"));
  assert.match(darkErrors[0], /^src\/styles\/theme\.css:9 --project-slate .*light/);
  // A colour function whose channels are all references follows them; only literal channels need a dark value.
  const referenced = cleanTheme
    .replace(
      "--duration-standard: 200ms;",
      "--duration-standard: 200ms; --edge-colour: 0 0% 0%; --edge: 0 1px 0 hsl(var(--edge-colour) / calc(.04 * var(--edge-strength)));",
    )
    .replace("--hairline: oklch(1 0 0 / .075);", "--hairline: oklch(1 0 0 / .075); --edge-colour: 0 0% 100%;");
  assert.deepEqual(auditFixture({ "src/styles/theme.css": referenced }).errors, []);
  // The tweakcn half is never policed for modes: tweakcn shares fonts, radius and shadows.
  assert.deepEqual(
    auditFixture({
      "src/styles/theme.css": cleanTheme.replace("--radius: 0.5rem;", "--radius: 0.5rem; --sidebar: #fcfcfc;"),
    }).errors,
    [],
  );
});

test("the theme file holds exactly one @media rule: the device rule, in Lane additions", () => {
  // #600: values that change with the device live in one rule, so they stay in one place.
  const deviceRule = "@media (max-width: 640px), (pointer: coarse) { :root { --text-field: 16px; } }";
  const withDeviceRule = `${cleanTheme}${deviceRule}\n`;
  assert.deepEqual(auditFixture({ "src/styles/theme.css": withDeviceRule }).errors, []);
  for (const second of [
    "@media (max-width: 768px) { :root { --space-2: 6px; } }",
    "@media (pointer: coarse) { :root { --text-field: 16px; } }",
    "@media (prefers-color-scheme: dark) { :root { --hairline: oklch(1 0 0 / .075); } }",
    deviceRule,
  ]) {
    const { errors } = auditFixture({ "src/styles/theme.css": `${withDeviceRule}${second}\n` });
    assert.equal(errors.length, 1, `${second}\n${errors.join("\n")}`);
    assert.match(errors[0], /^src\/styles\/theme\.css:11 @media .*one device rule/);
  }
  // The rule belongs to Lane's half: a re-paste replaces the tweakcn half wholesale.
  const inTweakcn = cleanTheme.replace("/* Lane additions */", `${deviceRule}\n/* Lane additions */`);
  const { errors } = auditFixture({ "src/styles/theme.css": inTweakcn });
  assert.equal(errors.length, 1, errors.join("\n"));
  assert.match(errors[0], /^src\/styles\/theme\.css:7 @media .*Lane additions/);
});

test("the retired spacing names --space-20 and --space-24 fail wherever they come back", () => {
  // #618: Tight would put both on 56px beside --space-16, so they are retired. Lane's names run to --space-16.
  for (const [file, contents] of [
    [
      "src/styles/theme.css",
      cleanTheme.replace("--duration-standard: 200ms;", "--duration-standard: 200ms; --lane-space-20: 56px;"),
    ],
    [
      "src/styles/theme-bridge.css",
      cleanBridge.replace("--accent: var(--accent-ink);", "--accent: var(--accent-ink); --space-24: var(--hairline);"),
    ],
    ["src/components/arc/foundation.css", `${cleanFoundation}:root { --space-20: 3.5rem; }\n`],
    ["src/components/chart.module.css", ".chart { height: calc(var(--space-20) * 2); }\n"],
    ["src/components/popup.module.css", ".popup { scroll-padding-bottom: var(--space-24, 1rem); }\n"],
    ["src/app/page.tsx", 'export default function Page() { return <div style={{ padding: "var(--space-24)" }} /> }\n'],
  ]) {
    const { errors } = auditFixture({ [file]: contents });
    const retired = errors.filter((error) => /retired/.test(error));
    assert.equal(retired.length, 1, `${file}\n${errors.join("\n")}`);
    assert.match(retired[0], new RegExp(`^${file.replaceAll(".", "\\.")}:\\d+ .*--(?:lane-)?space-2[04] .*--space-16`));
  }
});

test("hard-to-read text pairs warn in light and dark but never fail", () => {
  // tweakcn's stock Supabase preset: dark label on pale mint, and a dim dark-mode body text.
  const theme = cleanTheme
    .replace(
      "--primary: oklch(0.525 0.12 157.5); --primary-foreground: oklch(0.98 0 0);",
      "--primary: #72e3ad; --primary-foreground: #ffffff;",
    )
    .replace("--foreground: oklch(0.95 0 0);", "--foreground: hsl(0 0% 25%);");
  const { errors, warnings } = auditFixture({ "src/styles/theme.css": theme });
  assert.deepEqual(errors, []);
  assert.equal(warnings.length, 2, warnings.join("\n"));
  assert.match(warnings[0], /light: --primary-foreground on --primary is \d\.\d+:1/);
  assert.match(warnings[1], /dark: --foreground on --background is \d\.\d+:1/);
});

test("avatar initials on each avatar tone are contrast-checked in light and dark", () => {
  // A dark-mode tone left as a pale light value makes the light initials unreadable.
  const theme = cleanTheme
    .replace("--duration-standard: 200ms;", "--duration-standard: 200ms; --avatar-tone-slate: oklch(0.96 0.005 240);")
    .replace(
      "--hairline: oklch(1 0 0 / .075);",
      "--hairline: oklch(1 0 0 / .075); --avatar-tone-slate: oklch(0.9 0.005 240);",
    );
  const { errors, warnings } = auditFixture({ "src/styles/theme.css": theme });
  assert.deepEqual(errors, []);
  assert.equal(warnings.length, 1, warnings.join("\n"));
  assert.match(warnings[0], /dark: --foreground on --avatar-tone-slate is \d\.\d+:1/);
});

test("the theme CLI exits cleanly with contrast warnings and fails on rule breaks", () => {
  const script = join(import.meta.dirname, "token-contract.mjs");
  const run = (overrides) => {
    const root = themeFixture(overrides);
    try {
      return spawnSync(process.execPath, [script, "--root", root], { encoding: "utf8" });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  };
  const warned = run({
    "src/styles/theme.css": cleanTheme.replace(
      "--primary-foreground: oklch(0.98 0 0);",
      "--primary-foreground: oklch(0.6 0.1 157.5);",
    ),
  });
  assert.equal(warned.status, 0, warned.stderr);
  assert.match(warned.stdout + warned.stderr, /--primary-foreground on --primary/);
  const broken = run({ "src/components/row.module.css": ".row { gap: 8px; }" });
  assert.equal(broken.status, 1);
  assert.match(broken.stderr, /gap: 8px/);
});

test("a missing theme file is reported, not thrown", () => {
  const { errors } = auditFixture({ "src/styles/theme.css": undefined });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /src\/styles\/theme\.css.*missing/);
});
