import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import postcss from "postcss";
import { auditTokenReferences } from "./token-contract-css.mjs";
import { laneAdditionsMarker } from "./token-contract-theme.mjs";
import { contrastReport } from "./token-contract-contrast.mjs";

const read = (file) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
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

function resolve(value, values, trail = []) {
  return value.replace(/var\((--[\w-]+)\)/g, (_, name) => {
    assert.ok(!trail.includes(name), `Circular token: ${name}`);
    assert.ok(values[name], `Missing token: ${name}`);
    return resolve(values[name], values, [...trail, name]);
  });
}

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

// Lane's colours (#617, #633): the provenance doc's tables are the record, and the theme paints them word for word.
// The doc is an index with its tables in parts.
const provenance = read("docs/design-system/token-provenance.md");
const provenanceParts = [...provenance.matchAll(/\]\((token-provenance\/[\w-]+\.md)\)/g)].map(([, part]) =>
  read(`docs/design-system/${part}`),
);
const provenanceRows = [
  ...provenanceParts.join("\n").matchAll(/^\| *`(--[\w-]+)` *\| *`([^`]+)` *\|([^|]*)\| *`([^`]+)` *\|([^|]*)\|$/gm),
].map(([, name, light, lightSource, dark, darkSource]) => ({
  name,
  light,
  lightSource: lightSource.trim(),
  dark,
  darkSource: darkSource.trim(),
}));

// What the theme file itself sets each name to in one mode, outside Tailwind's @theme keys and the device rule.
function themeValues(dark) {
  const values = {};
  postcss.parse(css).each((node) => {
    if (node.type === "rule" && (node.selector === ":root" || (dark && node.selector === ".dark")))
      node.walkDecls((d) => {
        values[d.prop] = d.value;
      });
  });
  return values;
}

const declarations = [];
postcss.parse(css).walkDecls((d) => declarations.push(d));
// Shadows and the button edge are materials, not palette colours: their black and white stay Lane's own.
const material = /shadow|sheen|edge-colour/;
const colourLiteral = /#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb|color)\(|(?<![\w-])(?:black|white)\b/i;

test("the theme paints every colour in the provenance doc, light and dark, word for word", () => {
  assert.equal(provenanceRows.length, 93, "#617's 90 names and the three tweakcn slots Lane doesn't paint");
  for (const dark of [false, true]) {
    const values = themeValues(dark);
    for (const row of provenanceRows) {
      assert.ok(values[row.name], `${row.name} is not in the theme`);
      assert.equal(
        resolve(values[row.name], values),
        dark ? row.dark : row.light,
        `${dark ? "dark" : "light"} ${row.name}`,
      );
    }
  }
});

test("every colour the theme writes is a name in the provenance doc", () => {
  const recorded = new Set(provenanceRows.map((row) => row.name));
  for (const d of declarations)
    if (d.prop.startsWith("--") && !material.test(d.prop) && colourLiteral.test(d.value))
      assert.ok(recorded.has(d.prop), `${d.prop}: ${d.value} has no record in token-provenance.md`);
});

test("the theme writes no colour in hex, rgb() or LCH", () => {
  for (const d of declarations) {
    assert.doesNotMatch(d.value, /#[\da-f]{3,8}\b/i, `${d.prop}: ${d.value}`);
    assert.doesNotMatch(d.value, /\brgba?\(/i, `${d.prop}: ${d.value}`);
    assert.doesNotMatch(d.value, /(?<!ok)\blch\(|\bcolor\(/i, `${d.prop}: ${d.value}`);
  }
});

// Display P3 → OKLCH (CSS Color 4's matrices), to read a record's own value back.
const multiply = (matrix, vector) => matrix.map((row) => row[0] * vector[0] + row[1] * vector[1] + row[2] * vector[2]);
const p3ToXyz = [
  [0.4865709486482162, 0.26566769316909306, 0.1982172852343625],
  [0.2289745640697488, 0.6917385218365064, 0.079286914093745],
  [0, 0.04511338185890264, 1.043944368900976],
];
const xyzToLms = [
  [0.819022437996703, 0.3619062600528904, -0.1288737815209879],
  [0.0329836539323885, 0.9292868615863434, 0.0361446663506424],
  [0.0481771893596242, 0.2642395317527308, 0.6335478284694309],
];
const lmsToOklab = [
  [0.210454268309314, 0.7936177747023054, -0.0040720430116193],
  [1.9779985324311684, -2.42859224204858, 0.450593709617411],
  [0.0259040424655478, 0.7827717124575296, -0.8086757660377481],
];
function displayP3ToOklch(channels) {
  const decoded = channels.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const [L, a, b] = multiply(lmsToOklab, multiply(xyzToLms, multiply(p3ToXyz, decoded)).map(Math.cbrt));
  return { L, C: Math.hypot(a, b), h: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360 };
}

test("each colour taken straight from the library is its Display P3 record, written in oklch", () => {
  let checked = 0;
  for (const row of provenanceRows)
    for (const [value, source] of [
      [row.light, row.lightSource],
      [row.dark, row.darkSource],
    ]) {
      const record = source.match(/color\(display-p3 ([\d.]+) ([\d.]+) ([\d.]+)/);
      if (!record || /re-hued|hue moved|derived/.test(source)) continue;
      const want = displayP3ToOklch(record.slice(1).map(Number));
      const [L, C, h] = value
        .match(/^oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)$/)
        .slice(1)
        .map(Number);
      const hueGap = Math.abs(((want.h - h + 540) % 360) - 180);
      assert.ok(Math.abs(want.L - L) < 0.0015 && Math.abs(want.C - C) < 0.0015, `${row.name} ${value}: ${source}`);
      if (C > 0.02) assert.ok(hueGap < 0.2, `${row.name} ${value} hue: ${source}`);
      checked++;
    }
  assert.ok(checked >= 150, `only ${checked} values were read back from their records`);
});

// #617 measured these two in P3 at 4.08:1 and 4.00:1, from the library's unrounded values; every other pair,
// light and dark, passes AA. The theme's oklch is rounded to three places, so its ratios may differ by 0.05.
test("only dark-mode destructive reads below AA, measured as a P3 screen shows it", () => {
  const warnings = contrastReport(css)
    .map((warning) => warning.match(/^src\/styles\/theme\.css (.+) is ([\d.]+):1, below 4\.5:1$/))
    .map(([, pair, ratio]) => [pair, Number(ratio)])
    .sort();
  assert.deepEqual(
    warnings.map(([pair]) => pair),
    ["dark: --destructive on --card", "dark: --destructive-foreground on --destructive"],
  );
  for (const [[pair, ratio], measured] of warnings.map((warning, i) => [warning, [4.08, 4.0][i]]))
    assert.ok(Math.abs(ratio - measured) <= 0.05, `${pair} is ${ratio}:1, #617 measured ${measured}:1`);
});

// Lane's sizes and spacing (#618, #634): the provenance doc's part holds one table per heading, and the theme sets
// exactly those values, on a desktop and inside the one device rule.
const sizesPart = provenanceParts.find((part) => part.startsWith("# Size and spacing records"));
function sizeTable(heading) {
  const section = sizesPart?.split(/^## /m).find((part) => part.startsWith(`${heading}\n`));
  assert.ok(section, `the size and spacing part has no "## ${heading}" table`);
  return [...section.matchAll(/^\| *`(--[\w-]+)` *\|(?:[^|`]*\|)? *`([^`]+)` *\|([^|]*)\|$/gm)].map(
    ([, name, value, source]) => ({ name, value, source: source.trim() }),
  );
}

// A resolved length in px, part by part: "6px 12px", "16rem", "calc(0.25rem * 1)".
function pixels(value) {
  return value
    .split(/\s+(?![^(]*\))/)
    .map((part) => {
      const sum = part
        .replace(/^calc/, "")
        .replace(/(-?[\d.]+)(rem|px)\b/g, (_, n, unit) => n * (unit === "rem" ? 16 : 1));
      assert.match(sum, /^[\d.\s()*/+-]+$/, `${value} is not a length`);
      return `${Number(new Function(`return ${sum}`)().toFixed(3))}px`;
    })
    .join(" ");
}

const desktopNames = () => {
  const values = resolvedValues({ dark: false, phone: false });
  return (name) => pixels(resolve(values[name], values));
};

test("the theme sets every size the provenance doc records, with its library record", () => {
  const value = desktopNames();
  const sizes = sizeTable("Sizes");
  assert.deepEqual(
    sizes.map((row) => row.name),
    [
      "--lane-control-height-sm",
      "--lane-control-height-md",
      "--lane-control-height-lg",
      "--lane-button-padding-sm",
      "--lane-button-padding-md",
      "--lane-button-padding-lg",
      "--lane-textarea-padding",
      "--lane-sidebar-row-height",
      "--lane-header-height",
      "--lane-table-head-height",
      "--lane-menu-row-height",
      "--lane-menu-padding",
      "--lane-menu-item-padding",
      "--lane-toolbar-icon-size",
      "--lane-checkbox-size",
    ],
    "#618's eleven size names, the three-step ones one row a step",
  );
  for (const row of [...sizes, ...sizeTable("Unchanged sizes")]) {
    assert.equal(value(row.name), pixels(row.value), row.name);
    assert.ok(row.source, `${row.name} has no record`);
  }
  // The decided values, from #618's table.
  assert.deepEqual(
    sizes.map((row) => pixels(row.value)),
    [
      "24px",
      "28px",
      "32px",
      "8px",
      "10px",
      "12px",
      "6px 12px",
      "28px",
      "44px",
      "36px",
      "30px",
      "6px",
      "0px 18px 0px 14px",
      "28px",
      "14px",
    ],
  );
});

test("the sidebar stays 256px and Request rows 44px", () => {
  const value = desktopNames();
  assert.equal(value("--navigation-width"), "256px");
  assert.equal(value("--request-row-height"), "44px");
});

test("with a coarse pointer or a phone, the device rule sets the touch sizes the provenance doc records", () => {
  const touch = sizeTable("Touch sizes");
  assert.deepEqual(
    touch.map((row) => [row.name, row.value]),
    [
      ["--lane-control-height-sm", "28px"],
      ["--lane-control-height-md", "32px"],
      ["--lane-control-height-lg", "36px"],
      ["--lane-sidebar-row-height", "36px"],
      ["--lane-toolbar-icon-size", "32px"],
      ["--lane-menu-row-height", "36px"],
      ["--lane-touch-target", "44px"],
    ],
  );
  const device = [];
  postcss.parse(css).walkAtRules("media", (rule) => rule.walkDecls((d) => device.push(d.prop)));
  assert.deepEqual(
    device.sort(),
    [...touch.map((row) => row.name), "--lane-text-field", "--lane-text-field-floor"].sort(),
  );
  for (const dark of [false, true]) {
    const values = resolvedValues({ dark, phone: true });
    for (const [bridged, row] of [
      ["--control-height-sm", touch[0]],
      ["--control-height-md", touch[1]],
      ["--control-height-lg", touch[2]],
      ["--sidebar-row-height", touch[3]],
      ["--toolbar-icon-size", touch[4]],
      ["--menu-row-height", touch[5]],
      ["--touch-target", touch[6]],
    ])
      assert.equal(pixels(resolve(values[bridged], values)), pixels(row.value), bridged);
  }
  // With a mouse nothing extends: a control's hit area is the control.
  assert.equal(desktopNames()("--touch-target"), "0px");
});

test("the theme sets every spacing step the provenance doc records, and --space-20 and --space-24 are retired", () => {
  const value = desktopNames();
  const steps = sizeTable("Spacing");
  assert.deepEqual(
    steps.map((row) => [row.name, row.value]),
    [
      ["--lane-space-1", "4px"],
      ["--lane-space-2", "6px"],
      ["--lane-space-3", "10px"],
      ["--lane-space-4", "14px"],
      ["--lane-space-5", "18px"],
      ["--lane-space-6", "20px"],
      ["--lane-space-8", "24px"],
      ["--lane-space-10", "32px"],
      ["--lane-space-12", "40px"],
      ["--lane-space-16", "56px"],
    ],
  );
  for (const row of steps) {
    assert.equal(value(row.name), pixels(row.value), row.name);
    assert.equal(
      value(`--${row.name.slice("--lane-".length)}`),
      pixels(row.value),
      `the bridge's --${row.name.slice(7)}`,
    );
  }
  for (const file of [css, bridge, read("src/components/arc/foundation.css")])
    assert.doesNotMatch(file, /--(?:lane-)?space-(?:20|24)\b/);
  for (const words of [css, sizesPart])
    assert.match(words.replace(/\s+/g, " "), /the number is a position, not a size/i);
});

// The library's folder, as the provenance doc names it (or LANE_TOKEN_LIBRARY, a folder given to a run), so this
// file names no source either. The source is the folder name's first word.
const library = process.env.LANE_TOKEN_LIBRARY || provenance.match(/^The library is the folder `([^`/]+)`/m)?.[1];

test("the theme names no source: the library is named only in the provenance doc", () => {
  assert.ok(library, "token-provenance.md says “The library is the folder `…`”");
  const folder = library.replace(/\/+$/, "").split("/").at(-1);
  const source = folder.split("-")[0];
  assert.ok(source.length >= 3, `a source name in ${folder}`);
  // A CSS gradient keyword that starts with the same letters isn't a name.
  for (const file of [css, bridge]) assert.doesNotMatch(file, new RegExp(`${source}(?!-gradient)`, "i"));
  assert.ok(provenance.includes(`/${folder}\``), `the provenance doc gives the full path of ${folder}`);
});
