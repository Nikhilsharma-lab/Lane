import postcss from "postcss";
import { luminance, parseColour } from "./colour.mjs";
import { themeFiles } from "./token-contract-css.mjs";
import { darkScope, insideTheme } from "./token-contract-theme.mjs";

// Text-on-surface pairs tweakcn exports, avatar initials (--foreground) on Lane's avatar tones, and the
// colours read as text on the card: links, status words and Arc's tones (#617). Measured as a Display P3
// screen shows them. Nikhil may keep a pair below AA on purpose, so these are warnings for him, never failures.
export const contrastPairs = [
  ["foreground", "background"],
  ["card-foreground", "card"],
  ["popover-foreground", "popover"],
  ["primary-foreground", "primary"],
  ["secondary-foreground", "secondary"],
  ["muted-foreground", "background"],
  ["muted-foreground", "muted"],
  ["accent-foreground", "accent"],
  ["destructive-foreground", "destructive"],
  ["sidebar-foreground", "sidebar"],
  ["sidebar-primary-foreground", "sidebar-primary"],
  ["sidebar-accent-foreground", "sidebar-accent"],
  ...["blue", "green", "violet", "amber", "coral", "slate"].map((tone) => ["foreground", `avatar-tone-${tone}`]),
  ...[
    "muted-foreground",
    "destructive",
    "lane-link-ink",
    "lane-success",
    "lane-warning-ink",
    "lane-info",
    ...["teal", "sky", "orchid", "violet", "rose", "amber", "green"].map((tone) => `lane-tone-${tone}`),
  ].map((ink) => [ink, "card"]),
];
export const minimumContrast = 4.5;

// Linear-light sRGB of an opaque colour literal, or null for anything else (see-through,
// color-mix, unknown syntax): those pairs are skipped rather than guessed.
function linearRgb(value) {
  const colour = parseColour(value);
  return colour && colour.alpha >= 1 ? colour.linear : null;
}

// Reads tweakcn's light and dark slots the way the browser would: dark falls back to light,
// and var() references are followed within the same mode.
export function contrastReport(themeCss, file = themeFiles.theme) {
  const light = new Map();
  const dark = new Map();
  postcss.parse(themeCss, { from: file }).walkDecls((d) => {
    if (!d.prop.startsWith("--") || insideTheme(d) || d.parent.type !== "rule") return;
    if (darkScope.test(d.parent.selector)) dark.set(d.prop, d.value);
    else if (d.parent.selector === ":root") light.set(d.prop, d.value);
  });
  const resolve = (mode, name, seen = new Set()) => {
    if (seen.has(name)) return null;
    seen.add(name);
    const laneName = name.replace(/^--(?!lane-)/, "--lane-");
    const value =
      (mode === "dark" ? (dark.get(name) ?? dark.get(laneName)) : undefined) ?? light.get(name) ?? light.get(laneName);
    if (value === undefined) return null;
    const ref = value.trim().match(/^var\((--[\w-]+)\)$/);
    return ref ? resolve(mode, ref[1], seen) : linearRgb(value);
  };
  const warnings = [];
  for (const mode of ["light", "dark"])
    for (const [text, surface] of contrastPairs) {
      const ink = resolve(mode, `--${text}`);
      const paper = resolve(mode, `--${surface}`);
      if (!ink || !paper) continue;
      const [high, low] = [luminance(ink), luminance(paper)].sort((x, y) => y - x);
      const ratio = (high + 0.05) / (low + 0.05);
      if (ratio < minimumContrast)
        warnings.push(
          `${file} ${mode}: --${text} on --${surface} is ${ratio.toFixed(2)}:1, below ${minimumContrast}:1`,
        );
    }
  return warnings;
}
