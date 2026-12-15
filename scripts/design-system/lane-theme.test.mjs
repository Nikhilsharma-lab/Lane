import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import postcss from "postcss";
import { toHex, parseColour } from "./colour.mjs";
import { auditTokenReferences } from "./token-contract-css.mjs";
import { laneAdditionsMarker } from "./token-contract-theme.mjs";

const read = (file) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const mapping = JSON.parse(read("docs/design-system/references/polar/preview-mapping.json"));
const source = Object.fromEntries(
  JSON.parse(read("docs/design-system/references/polar/polar-token-comparison.json")).rows.map((row) => [
    row.name,
    row.definition,
  ]),
);
const css = read("src/styles/theme.css");
const bridge = read("src/styles/theme-bridge.css");

const productSources = {};
function collect(folder) {
  for (const entry of readdirSync(new URL(`../../${folder}`, import.meta.url), { withFileTypes: true })) {
    const file = `${folder}/${entry.name}`;
    if (entry.isDirectory()) collect(file);
    else if (/\.(?:css|tsx?)$/.test(file) && !/\.(?:test|spec|d)\./.test(file)) productSources[file] = read(file);
  }
}
collect("src");

test("Lane owns the global namespace and product styles have no legacy palette dependency", () => {
  const additions = css.slice(css.indexOf(`/* ${laneAdditionsMarker}`));
  postcss.parse(additions).walkDecls((d) => {
    if (d.prop.startsWith("--")) assert.ok(d.prop.startsWith("--lane-"), d.prop);
  });
  for (const [file, source] of Object.entries(productSources))
    assert.ok(!/--polar-|data-preview-palette/.test(source), file);
  assert.deepEqual(auditTokenReferences(productSources), []);
});

test("captured source evidence remains unchanged", () => {
  const manifest = JSON.parse(read("docs/design-system/references/polar/manifest.json"));
  for (const [file, digest] of Object.entries(manifest.files)) {
    assert.equal(
      createHash("sha256")
        .update(read(`docs/design-system/references/polar/${file}`))
        .digest("hex"),
      digest,
      file,
    );
  }
});

test("secondary accent and gradient states use the source blue family in both modes", () => {
  for (const dark of [false, true]) {
    const values = {};
    postcss.parse(css + "\n" + bridge).walkRules((rule) => {
      if (rule.selector === ":root" || (dark && rule.selector === ".dark"))
        rule.walkDecls((d) => {
          values[d.prop] = d.value;
        });
    });
    for (const [role, lightSource, darkSource] of [
      ["--lane-accent-strong", "--color-blue-700", "--color-blue-400"],
      ["--lane-link-ink", "--color-blue-700", "--color-blue-400"],
      ["--lane-gradient-from", "--color-blue-50", "--color-blue-950"],
      ["--lane-gradient-to", "--color-blue-200", "--color-blue-900"],
    ])
      assert.equal(toHex(resolve(values[role], values)), toHex(source[dark ? darkSource : lightSource]), role);
  }
});

function resolve(value, values, trail = []) {
  return value.replace(/var\((--[\w-]+)\)/g, (_, name) => {
    assert.ok(!trail.includes(name), `Circular token: ${name}`);
    assert.ok(values[name], `Missing token: ${name}`);
    return resolve(values[name], values, [...trail, name]);
  });
}

for (const dark of [false, true])
  test(`Lane ${dark ? "dark" : "light"} theme matches every approved source colour role`, () => {
    const expected = {},
      actual = {};
    for (const block of mapping) if (dark || !block.selector.includes(".dark")) Object.assign(expected, block.tokens);
    // Browser-serialized Lab values are compared using the captured upstream definition.
    for (const [key, value] of Object.entries(expected))
      if (key.startsWith("--polar-") && value.startsWith("lab("))
        expected[key] = resolve(source[key.replace("--polar-", "--")], source);
    postcss.parse(css + "\n" + bridge).walkRules((rule) => {
      if (rule.selector !== ":root" && !(dark && rule.selector === ".dark")) return;
      rule.walkDecls((d) => {
        actual[d.prop] = d.value;
      });
    });
    for (const [key, value] of Object.entries(expected)) {
      if (key.startsWith("--polar-")) continue;
      assert.ok(actual[key], `Missing product role: ${key}`);
      const want = resolve(value, expected),
        got = resolve(actual[key], actual);
      if (parseColour(want) && parseColour(got)) assert.equal(toHex(got), toHex(want), key);
      else assert.equal(got, want, key);
    }
    assert.equal(actual["--spacing"], "0.25rem");
    assert.equal(actual["--font-sans"], "Geist, sans-serif");
    assert.equal(actual["--radius"], "0.5rem");
    assert.ok(!css.includes("data-preview-palette"), "Product theme must not depend on fixture attributes");
  });

// The nine names Arc's Pro screens read (#600). Tone values are #617's resolution table, word for word.
const proScreenNames = {
  "--tone-teal": ["oklch(0.508 0.117 209.4)", "oklch(0.829 0.19 206.2)"],
  "--tone-sky": ["oklch(0.536 0.201 251)", "oklch(0.793 0.152 225.4)"],
  "--tone-orchid": ["oklch(0.534 0.202 340.7)", "oklch(0.857 0.138 340.6)"],
  "--tone-violet": ["oklch(0.525 0.159 273.7)", "oklch(0.808 0.106 275.7)"],
  "--tone-rose": ["oklch(0.526 0.2 22.1)", "oklch(0.784 0.161 23.7)"],
  "--tone-amber": ["oklch(0.522 0.18 37.2)", "oklch(0.801 0.158 48.5)"],
  "--tone-green": ["oklch(0.491 0.171 147.6)", "oklch(0.805 0.218 146.7)"],
  "--text-field": ["14px", "14px"],
  "--text-field-floor": ["0px", "0px"],
};

// What a name resolves to on the page in one mode, on a desktop or on a phone: theme rules, then the bridge.
function resolvedValues({ dark, phone }) {
  const values = {};
  const applies = (rule) => {
    if (rule.parent?.type === "atrule" && !phone) return false;
    return rule.selector === ":root" || (dark && rule.selector === ".dark");
  };
  for (const file of [css, bridge])
    postcss.parse(file).walkRules((rule) => {
      if (applies(rule))
        rule.walkDecls((d) => {
          values[d.prop] = d.value;
        });
    });
  return values;
}

test("the nine names Arc's Pro screens read are Lane additions in light and dark, bridged by plain renames", () => {
  for (const dark of [false, true]) {
    const values = resolvedValues({ dark, phone: false });
    for (const [name, modes] of Object.entries(proScreenNames)) {
      const rename = bridge.match(new RegExp(`^\\s*${name}: (var\\(--[\\w-]+\\));`, "m"));
      assert.equal(rename?.[1], `var(--lane-${name.slice(2)})`, name);
      assert.equal(resolve(values[name], values), modes[dark ? 1 : 0], `${dark ? "dark" : "light"} ${name}`);
    }
  }
});

test("the one device rule sets both field names to 16px on phones and touch screens", () => {
  const rules = [];
  postcss.parse(css).walkAtRules("media", (rule) => rules.push(rule.params));
  assert.deepEqual(rules, ["(max-width: 640px), (pointer: coarse)"]);
  for (const dark of [false, true]) {
    const values = resolvedValues({ dark, phone: true });
    assert.equal(resolve(values["--text-field"], values), "16px");
    assert.equal(resolve(values["--text-field-floor"], values), "16px");
  }
});

test("Arc's foundation declares every name the Pro screens read, so the coverage check reaches them", () => {
  const declared = new Set();
  postcss.parse(read("src/components/arc/foundation.css")).walkDecls((d) => declared.add(d.prop));
  for (const name of Object.keys(proScreenNames)) assert.ok(declared.has(name), name);
});
