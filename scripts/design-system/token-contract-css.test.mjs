import { test } from "node:test";
import assert from "node:assert/strict";
import * as tokenContract from "./token-contract-css.mjs";
import { auditCss } from "./token-contract-css.mjs";

test("rejects fixed visual values including fallbacks and local tokens", () => {
  for (const declaration of [
    "padding: 12px",
    "border-radius: .5rem",
    "color: #fff",
    "background: rgb(0 0 0 / .5)",
    "box-shadow: 0 2px 4px black",
    "--row: 32px",
    "gap: var(--gap, 8px)",
    "font-weight: 500",
    "line-height: 1.4",
    "color: color-mix(in oklab, var(--foreground) 20%, transparent)",
  ]) {
    assert.ok(auditCss(`.control { ${declaration} }`).length, declaration);
  }
});
test("accepts tokens, derived spacing and geometric mechanics", () => {
  assert.deepEqual(
    auditCss(
      ".control { padding: var(--space-2); width: calc(var(--space-1) * 10); border-radius: var(--radius-control); opacity: var(--opacity-disabled); transform: scale(.98); height: 100%; margin: 0; line-height: 1; }",
    ),
    [],
  );
});
test("opacity, layers and alternate colour syntaxes cannot bypass the theme", () => {
  for (const declaration of [
    "opacity: .45",
    "z-index: 51",
    "stroke-width: 1.75",
    "color: lab(60 0 0)",
    "color: lch(60 0 0)",
    "color: color(display-p3 1 0 0)",
    "font-family: Arial",
    "padding: 2ch",
  ]) {
    assert.ok(auditCss(`.control { ${declaration} }`).length, declaration);
  }
  assert.deepEqual(
    auditCss(".control { opacity: 0; z-index: var(--lane-layer-dialog); color: currentColor; font-family: inherit; }"),
    [],
  );
});
test("undefined tokens fail while declared runtime slots and explicit fallbacks remain valid", () => {
  assert.equal(typeof tokenContract.auditTokenReferences, "function");
  const sources = {
    "src/styles/theme.css": ":root { --lane-gap: 1rem; }",
    "src/components/example.tsx": 'const style = { "--measured-height": height }',
    "src/components/example.css":
      ".x { gap: var(--missing); height: var(--measured-height); color: var(--optional-ink, currentColor); padding: var(--lane-gap); }",
  };
  assert.deepEqual(tokenContract.auditTokenReferences(sources), [
    "src/components/example.css:1 --missing has no definition or runtime provider",
  ]);
  assert.deepEqual(
    tokenContract.auditTokenReferences({
      "src/components/test.css": ".x { width: var(--radix-popover-trigger-width); }",
    }),
    [],
  );
});

test("pages cannot redefine shared control tokens even with token-valued overrides", () => {
  for (const token of ["--button-padding-sm", "--input-background", "--badge-gap", "--segment-radius"]) {
    const css = `.page { ${token}: var(--space-1) }`;
    assert.equal(auditCss(css, "src/components/shell/page.module.css").length, 1, token);
    assert.deepEqual(auditCss(css, "src/styles/theme-bridge.css"), []);
    assert.deepEqual(auditCss(css, "src/components/arc/button/button.module.css"), []);
  }
  assert.deepEqual(
    auditCss(".page { padding: var(--button-padding-sm); --content-width: calc(var(--space-1) * 80) }"),
    [],
  );
  assert.deepEqual(auditCss(".row[data-selected] { --badge-background: var(--selection-background) }"), []);
});
test("only the theme file has dark-mode selectors; light/dark differences are theme tokens", () => {
  for (const css of [
    ':global([data-theme="dark"]) .thumb { box-shadow: none; }',
    ":global(.dark) .row { background: var(--surface); }",
    ".dark .row { color: var(--foreground); }",
    "@media (prefers-color-scheme: dark) { .row { color: var(--foreground); } }",
  ]) {
    const errors = auditCss(css, "src/components/shell/page.module.css");
    assert.equal(errors.length, 1, `${css}\n${errors.join("\n")}`);
    assert.match(errors[0], /^src\/components\/shell\/page\.module\.css:1 .*dark/);
    assert.deepEqual(auditCss(css, "src/styles/theme.css"), []);
  }
  assert.deepEqual(
    auditCss(
      ".darkMode .row, .dark-panel { color: var(--foreground); } @media (prefers-color-scheme: light) { .x { color: var(--foreground); } }",
      "src/components/shell/page.module.css",
    ),
    [],
  );
});
test("responsive thresholds and comments are not declarations", () => {
  assert.deepEqual(
    auditCss("/* old padding: 8px */ @media (max-width: 640px) { .x { padding: var(--space-2); } }"),
    [],
  );
});
test("accessibility clipping allows only its mechanical declarations", () => {
  assert.deepEqual(auditCss(".srOnly { width: 1px; height: 1px; margin: -1px; clip: rect(0,0,0,0); }"), []);
  assert.ok(auditCss(".srOnly { padding: 12px; color: #fff; }").length);
});
test("mask paint is geometry; visual paint is not", () => {
  assert.deepEqual(auditCss(".x { mask-image: linear-gradient(black, transparent); }"), []);
  assert.ok(auditCss(".x { background: black; }").length);
});
test("palette token names are not literal colours", () => {
  assert.deepEqual(auditCss(".x { color: var(--label-purple); background: var(--project-blue); }"), []);
});
test("nothing reads the retired Supabase token names", () => {
  for (const value of [
    "var(--sb-spacing)",
    "calc(var(--sb-spacing) * 2)",
    "var(--sidebar-width, var(--sb-sidebar-width))",
  ]) {
    const errors = auditCss(`.x { padding: ${value}; }`, "src/components/shell/page.module.css");
    assert.equal(errors.length, 1, value);
    assert.match(errors[0], /retired --sb-\* token/);
  }
});

test("the repo check no longer exempts the retired Supabase-era token files", () => {
  assert.ok(auditCss(":root { --sb-foreground: oklch(0.1 0 0); }", "src/styles/supabase-tokens.css").length);
  assert.ok(
    auditCss(
      ":root { --overlay: color-mix(in oklab, var(--background) 80%, transparent); }",
      "src/styles/lane-arc-theme.css",
    ).length,
  );
  assert.deepEqual(auditCss(":root { --hairline: oklch(0 0 0 / .081); }", "src/styles/theme.css"), []);
});
