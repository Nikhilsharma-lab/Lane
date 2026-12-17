import postcss from "postcss";
import { themeFiles } from "./token-contract-css.mjs";

// The one-theme-file contract (#87, #90). Paths are parameters so fixtures can point the
// same rules at their own files.

// Spacing names retired in #618: Tight would put both on 56px beside --space-16, three names for one value.
// Lane's spacing names run to --space-16; no file in src/ (theme, bridge, Arc's foundation, product code) may
// declare or read either again. Comments may name them.
const retiredSpacing = /--(?:lane-)?space-(?:20|24)(?![\w-])/g;
export function auditRetiredNames(source, file) {
  const errors = [];
  const code = source.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " "));
  for (const match of code.matchAll(retiredSpacing)) {
    const line = code.slice(0, match.index).split("\n").length;
    errors.push(
      `${file}:${line} ${match[0]} is retired (#618): Lane's spacing names run to --space-16; use --space-16`,
    );
  }
  return errors;
}

// Known places the one-theme-file rule does not reach, recorded so the check is honest.
export const themeExemptions = [
  {
    arcSlot: "--icon-size",
    reason: "Arc's per-slot icon variable: each slot points it at a theme icon size; it has no value of its own",
  },
];

// Everything after this comment is Lane's half; everything before it is the tweakcn paste.
export const laneAdditionsMarker = "Lane additions";

// Splits the theme file at the marker. Returns null when the marker is gone, so a careless
// re-paste that wipes Lane's half is caught.
function splitTheme(css, file) {
  const tree = postcss.parse(css, { from: file });
  const marker = tree.nodes.findIndex((node) => node.type === "comment" && node.text.startsWith(laneAdditionsMarker));
  if (marker === -1) return null;
  return { tree, tweakcn: tree.nodes.slice(0, marker), additions: tree.nodes.slice(marker + 1) };
}

// The one device rule (#600): values that change with the device (16px fields, touch sizes) sit
// in a single media rule in Lane additions. Any other @media in the theme file would be a second
// place a device's look is decided, so it fails.
export const deviceRule = "(max-width: 640px), (pointer: coarse)";
const normaliseMedia = (params) =>
  params
    .replace(/\s+/g, " ")
    .replace(/\s*,\s*/g, ", ")
    .trim();

function auditDeviceRule(theme, file) {
  const errors = [];
  const inAdditions = new Set(theme.additions);
  let seen = false;
  theme.tree.walkAtRules("media", (rule) => {
    const line = `${file}:${rule.source.start.line} @media ${rule.params}`;
    if (normaliseMedia(rule.params) !== deviceRule)
      errors.push(`${line} is not the one device rule (@media ${deviceRule}): the theme file allows only that one`);
    else if (!inAdditions.has(rule))
      errors.push(`${line} must sit at the top level of Lane additions, below the tweakcn paste`);
    else if (seen) errors.push(`${line} repeats the one device rule: put its values in the first one`);
    else seen = true;
  });
  return errors;
}

export const darkScope = /\.dark\b|\[data-theme=["']?dark/;
const colourLiteral = /#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(|(?<![\w-])(?:black|white)\b(?!-)/i;
// A colour function whose colour channels are only var() references (hsl(var(--edge) / .1))
// follows those references, so it is not a literal; its alpha may still be a number.
const referencedColour = /\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(\s*(?:var\(--[\w-]+\)\s*)+(?=[/)])/gi;
const hasColourLiteral = (value) => colourLiteral.test(value.replace(referencedColour, "var-colour("));

// A literal colour in Lane additions is assumed to change between light and dark, so it
// needs both values even when they match; otherwise dark mode silently falls back to light.
// Expressions over tweakcn slots (var(), color-mix of a slot) inherit their mode from the slot.
export function auditThemeFile(css, file = themeFiles.theme) {
  const theme = splitTheme(css, file);
  if (!theme)
    return [`${file} has no /* ${laneAdditionsMarker} */ marker: restore Lane's half below the tweakcn paste`];
  const errors = [];
  // A re-paste replaces the tweakcn half wholesale; an addition sharing one of its names
  // (its @theme inline keys included) would silently fight it.
  const tweakcnNames = new Set();
  for (const node of theme.tweakcn)
    node.walkDecls?.((d) => {
      if (d.prop.startsWith("--")) tweakcnNames.add(d.prop);
    });
  for (const node of theme.additions)
    node.walkDecls?.((d) => {
      if (tweakcnNames.has(d.prop))
        errors.push(
          `${file}:${d.source.start.line} ${d.prop} is a name tweakcn exports: give the Lane addition its own name and point consumers at it in the bridge`,
        );
    });
  errors.push(...auditDeviceRule(theme, file));
  const light = new Map();
  const dark = new Map();
  for (const node of theme.additions)
    node.walkDecls?.((d) => {
      if (!d.prop.startsWith("--") || insideTheme(d)) return;
      const scope = d.parent.type === "rule" && darkScope.test(d.parent.selector) ? dark : light;
      if (!scope.has(d.prop)) scope.set(d.prop, d);
    });
  for (const [name, d] of light)
    if (!dark.has(name) && hasColourLiteral(d.value)) {
      errors.push(
        `${file}:${d.source.start.line} ${name} has a light colour but no dark value: add it to the Lane additions .dark block`,
      );
    }
  for (const [name, d] of dark)
    if (!light.has(name)) {
      errors.push(
        `${file}:${d.source.start.line} ${name} has a dark value but no light value: add it to the Lane additions :root block`,
      );
    }
  return errors;
}

// Custom properties that reach the page. Tailwind's `@theme inline` keys only shape utility
// classes and emit no property, so they do not count as defined.
export const insideTheme = (node) => {
  for (let p = node.parent; p; p = p.parent) if (p.type === "atrule" && p.name === "theme") return true;
  return false;
};
const declaredNames = (tree) => {
  const names = new Set();
  tree.walkDecls((d) => {
    if (d.prop.startsWith("--") && !insideTheme(d)) names.add(d.prop);
  });
  return names;
};
const modeScope = /\.dark\b|data-theme|prefers-color-scheme/;

// The bridge is plumbing: `--hook: var(--name);` and nothing else, so values live in one
// file and the path from theme to screen is one hop. Anything that changes between light
// and dark belongs in Lane additions, never in a bridge selector.
export function auditBridge(css, themeCss, file = themeFiles.bridge) {
  const errors = [];
  const defined = themeCss === null ? null : declaredNames(postcss.parse(themeCss));
  const modeRules = new Set();
  const tree = postcss.parse(css, { from: file });
  tree.walkRules((rule) => {
    const atRule = rule.parent?.type === "atrule" ? `${rule.parent.name} ${rule.parent.params}` : "";
    if (modeScope.test(rule.selector) || modeScope.test(atRule)) {
      modeRules.add(rule);
      errors.push(
        `${file}:${rule.source.start.line} ${rule.selector} is a mode-specific selector: put light and dark values in Lane additions`,
      );
    }
  });
  tree.walkDecls((d) => {
    if (modeRules.has(d.parent)) return;
    const rename = d.value.trim().match(/^var\((--[a-z0-9-]+)\)$/i);
    if (!rename)
      errors.push(
        `${file}:${d.source.start.line} ${d.prop}: ${d.value} is a value, not a rename: move it to the theme file`,
      );
    else if (defined && !defined.has(rename[1]))
      errors.push(`${file}:${d.source.start.line} ${d.prop} reads ${rename[1]}, which the theme file does not define`);
  });
  return errors;
}

// Arc's own values sit in a lower cascade layer; they can only paint where Lane leaves an
// Arc name undefined. Every name Arc declares must therefore be defined by the theme or bridge.
export function auditArcCoverage(foundationCss, themeCss, bridgeCss, file = themeFiles.foundation) {
  const defined = new Set([
    ...declaredNames(postcss.parse(themeCss ?? "")),
    ...declaredNames(postcss.parse(bridgeCss ?? "")),
  ]);
  const slots = new Set(themeExemptions.filter((exemption) => exemption.arcSlot).map((exemption) => exemption.arcSlot));
  const reported = new Set();
  const errors = [];
  postcss.parse(foundationCss, { from: file }).walkDecls((d) => {
    if (!d.prop.startsWith("--") || defined.has(d.prop) || slots.has(d.prop) || reported.has(d.prop)) return;
    reported.add(d.prop);
    errors.push(
      `${file}:${d.source.start.line} ${d.prop} is not defined by the theme file or bridge, so Arc's default can paint`,
    );
  });
  return errors;
}
