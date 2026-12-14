// PROTOTYPE (#617), throwaway: turns Nikhil's local token library into candidate values for every colour name in
// src/styles/theme.css, in oklch, and writes them for the colour picker route. Lives on prototype/617-colours only.
// Usage: node scripts/proto-617/palette.mjs <token library folder> [notes folder]
// Writes src/app/proto-colours/palettes.json, and MAPPING.md (the draft provenance table) into the folder given as the second
// argument (the run script uses its notes folder outside the repo; the table is too long to commit).
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { lchToOklch, oklchToSrgb, srgbToOklch, hexToRgb, round, css, parseLch } from "./color-math.mjs";
import { p3ToOklch, inP3, fitP3, oklchToP3, ratioP3 } from "./color-math.mjs";

const dir = process.argv[2];
if (!dir) throw new Error("Pass the token library folder.");
const lib = (theme) => JSON.parse(readFileSync(join(dir, "themes", `${theme}.json`), "utf8")).values["2x"];
const library = { light: lib("light"), dark: lib("dark") };

// --- The primary and its steps (decided in #600) -----------------------------------------------------------------
const HUE = 66.2;
const PEACH = [0.925, 0.052, HUE]; // #ffe0c2
const DEEP = round(srgbToOklch(hexToRgb("#905200"))[0], 3); // the light-page link and focus step, #905200
const deep = [DEEP, 0.12, HUE];

// --- Sources -----------------------------------------------------------------------------------------------------
// A source is a library token on one of its surfaces (base, sidebar, elevated, menu), optionally re-hued to the
// primary: the library's accent-tinted steps (selection) were generated from its own indigo accent.
const lib_ = (surface, token, extra = {}) => ({ surface, token: `color.${token}`, ...extra });
const B = (t, x) => lib_("base", t, x);
const S = (t, x) => lib_("sidebar", t, x);
const M = (t, x) => lib_("menu", t, x);
const El = (t, x) => lib_("elevated", t, x);
const own = (light, dark, note) => ({ own: { light, dark }, note });
// Orchid has no library family. It sits at the hue halfway between purple (288) and red (29, i.e. 389) and follows the
// library's rules there: light is the Bg step (lch L 42.969, chroma the mean of purple's 59.31 and red's 73), dark the
// Text step (L 80, C 80).
const ORCHID = { light: [42.969, 66.2, 338.7], dark: [80, 80, 338.7] };

function resolve(src, theme) {
  if (src.own) return { value: src.own[theme], from: src.note };
  if (src.orchid) {
    const ok = fitP3(lchToOklch(ORCHID[theme]));
    return {
      value: css(ok),
      from: `derived: lch(${ORCHID[theme].join(" ")}), the library's ${theme === "light" ? "Bg" : "Text"} rule at hue 338.7, fitted to P3`,
    };
  }
  // The library's own Display P3 value is the source (Nikhil, 2026-12-14); its LCH and RGB are listed for provenance.
  const raw = library[theme][src.surface].LCH[src.token];
  const rgb = library[theme][src.surface].RGB[src.token];
  const p3 = library[theme][src.surface].P3[src.token];
  const m = p3.match(/^color\(display-p3 ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.]+))?\)$/);
  if (!m) throw new Error(`Not a plain display-p3 colour: ${p3}`);
  let ok = p3ToOklch([Number(m[1]), Number(m[2]), Number(m[3])]);
  const alpha = m[4] === undefined ? 1 : Number(m[4]);
  let note = "";
  if (src.rehue) {
    ok = fitP3([ok[0], ok[1], HUE]);
    note = ", re-hued to the primary";
  }
  if (src.rehue96) {
    ok = fitP3([ok[0], ok[1], WARN_HUE]);
    note = `, hue moved to ${WARN_HUE} and fitted to P3`;
  }
  return {
    value: css(ok, alpha),
    from: `${src.surface}.${src.token.slice(6)} ${p3.replace(/(\d\.\d{4})\d+/g, "$1")}; ${raw} ${rgb}${note}`,
    lib: { surface: src.surface, token: src.token, lch: raw, rgb, p3 },
  };
}

// --- Lane names -> sources ([light, dark]; one entry means both) -----------------------------------------------
const both = (s) => [s, s];
const MAP = {
  // tweakcn half
  "--background": both(S("bgBase")),
  "--foreground": both(B("labelBase")),
  "--card": both(B("bgBase")),
  "--card-foreground": both(B("labelBase")),
  "--popover": both(M("bgBase")),
  "--popover-foreground": both(M("labelBase")),
  "--secondary": both(B("bgShade")),
  "--secondary-foreground": both(B("labelBase")),
  "--muted": both(B("bgShade")),
  "--muted-foreground": both(B("labelMuted")),
  // --accent, --accent-foreground and --border are left out: the bridge repoints them (at the brand ink and the
  // hairline), and the prototype's override must not outrank that. The build sets their tweakcn values anyway.
  "--destructive": both(B("redBg")),
  "--destructive-foreground": both(B("redForeground")),
  "--input": both(B("bgBorder")),
  "--chart-2": both(B("blueMid")),
  "--chart-3": both(B("greenMid")),
  "--chart-4": both(B("purpleMid")),
  "--chart-5": both(B("yellowMid")),
  "--sidebar": both(S("bgBase")),
  "--sidebar-foreground": both(S("labelBase")),
  "--sidebar-accent": both(S("sidebarLinkBg")),
  "--sidebar-accent-foreground": both(S("labelTitle")),
  "--sidebar-border": both(S("bgBorder")),
  // Lane additions: text, surfaces, lines
  "--lane-text-muted": both(B("labelMuted")),
  "--lane-surface-muted": both(B("bgShade")),
  "--lane-hairline": both(B("bgBorder")),
  "--lane-border-strong": both(B("bgBorderSolid")),
  "--lane-border-overlay": both(M("bgBorder")),
  "--lane-input-border-hover": both(B("bgBorderSolidHover")),
  "--lane-pressed-wash": both(B("sidebarLinkBgActive")),
  "--lane-nav-hover": both(S("sidebarLinkBg")),
  "--lane-input-background": both(B("bgBase")),
  "--lane-button-secondary-background": both(B("controlSecondary")),
  "--lane-button-secondary-hover": both(B("controlSecondaryHover")),
  "--lane-dialog-surface": both(El("bgBase")),
  "--lane-accent-subtle": both(B("bgSelected", { rehue: true })),
  // status
  // Light pages take the library's deeper Bg step, which reads as text (AA) on the card and on a soft wash of
  // itself; its Text step falls to 3.6-4.3:1 there. Dark pages take the Text step.
  "--lane-success": [B("greenBg"), B("greenText")],
  "--lane-success-border": both(B("greenBase")),
  "--lane-warning": [B("yellowBg", { rehue96: true }), B("yellowText", { rehue96: true })],
  "--lane-warning-border": both(B("yellowBase", { rehue96: true })),
  "--lane-warning-ink": [B("yellowBg", { rehue96: true }), B("yellowText", { rehue96: true })],
  "--lane-info": [B("blueBg"), B("blueText")],
  "--lane-destructive-hover": both(B("redMid")),
  "--lane-input-error-background": both(B("redTint")),
  "--lane-input-error-border": both(B("redBase")),
  // Project dots, avatar tones, label
  "--lane-project-blue": both(B("blueMid")),
  "--lane-project-green": both(B("greenMid")),
  "--lane-project-violet": both(B("purpleMid")),
  "--lane-project-amber": both(B("yellowMid")),
  "--lane-project-coral": both(B("orangeMid")),
  "--lane-project-slate": both(B("labelFaint")),
  "--lane-avatar-tone-blue": both(B("blueTint")),
  "--lane-avatar-tone-green": both(B("greenTint")),
  "--lane-avatar-tone-violet": both(B("purpleTint")),
  "--lane-avatar-tone-amber": both(B("yellowTint")),
  "--lane-avatar-tone-coral": both(B("orangeTint")),
  "--lane-avatar-tone-slate": both(B("bgShade")),
  "--lane-label-purple": both(B("purpleText")),
  // Arc's neutral ramp, page to ink
  "--lane-neutral-0": both(S("bgBase")),
  "--lane-neutral-1": both(B("bgBase")),
  "--lane-neutral-2": both(B("bgShade")),
  "--lane-neutral-3": both(B("bgBorderFaint")),
  "--lane-neutral-4": both(B("bgBorder")),
  "--lane-neutral-5": both(B("bgBorderSolid")),
  "--lane-neutral-6": both(B("bgBorderSolidHover")),
  "--lane-neutral-7": both(B("labelFaint")),
  "--lane-neutral-8": both(B("bgBorderStrong")),
  "--lane-neutral-9": both(B("labelMuted")),
  "--lane-neutral-10": both(B("labelBaseHover")),
  "--lane-neutral-11": both(B("labelBase")),
  // The seven tones Arc's Pro screens read (icon tints, and badge words on a 10-12% wash of the tone): the Bg step
  // on light pages, the Text step on dark, as for status. Orchid is derived; amber takes orange, so it stays apart
  // from the primary (66) and the warning yellow (97).
  "--lane-tone-teal": [B("tealBg"), B("tealText")],
  "--lane-tone-sky": [B("blueBg"), B("blueText")],
  "--lane-tone-orchid": both({ orchid: true }),
  "--lane-tone-violet": [B("purpleBg"), B("purpleText")],
  "--lane-tone-rose": [B("redBg"), B("redText")],
  "--lane-tone-amber": [B("orangeBg"), B("orangeText")],
  "--lane-tone-green": [B("greenBg"), B("greenText")],
};

// Warning moves to yellow at about hue 96 (#600), at least 30 degrees from the primary's 66.2. The library's yellow
// family sits near hue 90 in oklch; 97 is the nearest whole hue that clears 30.
const WARN_HUE = 97;

// Primary-driven names per variant. "peach": the #ffe0c2 fill everywhere, dark text on it. "mixed": the peach fill, with the deep step for controls on light pages. "deep": #905200 with white
// text on light pages, the peach fill on dark pages.
function primaryNames(variant) {
  if (variant === "ink") return inkNames();
  const ink = resolve(B("labelTitle"), "light").value;
  const peach = css(PEACH);
  const deepCss = css(deep);
  const lightFill = variant === "deep" ? deepCss : peach;
  const lightFillText = variant === "deep" ? "oklch(1 0 0)" : ink;
  const lightHover = variant === "deep" ? css([DEEP - 0.05, 0.11, HUE]) : css([0.895, 0.06, HUE]);
  const note = "primary, decided in #600";
  return {
    "--primary": own(lightFill, peach, note),
    "--primary-foreground": own(lightFillText, ink, `${note}: dark text on the peach fill`),
    "--sidebar-primary": own(lightFill, peach, note),
    "--sidebar-primary-foreground": own(lightFillText, ink, note),
    "--lane-primary-hover": own(lightHover, css([0.95, 0.04, HUE]), `${note}: one step toward the page`),
    "--ring": own(deepCss, peach, "link and focus: the deep step on light pages, the primary on dark"),
    "--sidebar-ring": own(deepCss, peach, "link and focus"),
    "--chart-1": own(deepCss, peach, "brand ink"),
    // Arc paints chosen switches, checkboxes and radios, and the info alert's icon, with this accent. "mixed" keeps the
    // peach button fill but gives these the deep step on light pages, where peach on the page is about 1.2:1.
    "--lane-accent-ink": own(variant === "peach" ? peach : deepCss, peach, "switch, checkbox, radio and info icon"),
    "--lane-accent-ink-foreground": own(variant === "peach" ? ink : "oklch(1 0 0)", ink, "their glyph"),
    "--lane-accent-strong": own(deepCss, peach, "link and focus"),
    "--lane-link-ink": own(deepCss, peach, "link"),
    "--lane-gradient-from": own(css([0.975, 0.018, HUE]), css([0.26, 0.03, HUE]), "brand gradient over the primary"),
    "--lane-gradient-to": own(peach, css([0.38, 0.07, HUE]), "brand gradient over the primary"),
    // The edge on the fill: a ring of the button's own text colour at 20%, so it darkens the peach and lightens the deep
    // fill. Danger buttons share this shadow, which is why it reads currentColor rather than the brand.
    "--lane-button-raised-shadow": own(
      "var(--lane-button-shadow-drop), inset 0 0 0 1px color-mix(in oklab, currentColor 20%, transparent)",
      "var(--lane-button-shadow-drop), inset 0 0 0 1px color-mix(in oklab, currentColor 20%, transparent)",
      "the edge on the fill",
    ),
  };
}

// "ink" (Nikhil, 2026-12-14): the peach palette, but the primary button is near black on light pages and near white
// on dark ones, from the library's text ramp. Chosen switches, checkboxes, radios and the info alert's icon match the
// buttons (Nikhil, 2026-12-14). Links, focus and the gradient stay as in "peach". The button needs no edge, so Lane's
// own raised shadow stays.
function inkNames() {
  const { "--lane-button-raised-shadow": _edge, ...peachNames } = primaryNames("peach");
  const lib = (light, dark, note) => ({ pair: [B(light[0]), B(dark[0])], themes: [light[1], dark[1]], note });
  return {
    ...peachNames,
    "--primary": lib(
      ["labelTitle", "light"],
      ["labelBase", "dark"],
      "button fill: near black on light, near white on dark",
    ),
    "--primary-foreground": lib(
      ["bgBase", "light"],
      ["labelTitle", "light"],
      "button text: the light page on near black, near black on near white",
    ),
    "--sidebar-primary": lib(["labelTitle", "light"], ["labelBase", "dark"], "button fill"),
    "--sidebar-primary-foreground": lib(["bgBase", "light"], ["labelTitle", "light"], "button text"),
    "--lane-primary-hover": lib(
      ["labelBase", "light"],
      ["labelTitleHover", "dark"],
      "one step lighter on light, one step toward the page on dark",
    ),
    "--lane-accent-ink": lib(["labelTitle", "light"], ["labelBase", "dark"], "controls match the button fill"),
    "--lane-accent-ink-foreground": lib(["bgBase", "light"], ["labelTitle", "light"], "their marks"),
  };
}

function build(variant) {
  const out = { light: {}, dark: {} };
  const rows = [];
  const entries = { ...Object.fromEntries(Object.entries(MAP).map(([k, v]) => [k, v])), ...primaryNames(variant) };
  for (const [name, spec] of Object.entries(entries)) {
    // { pair, themes } takes each side from a named library theme (the ink buttons cross over: near-black text on the
    // dark page's near-white fill comes from the light theme's ramp).
    const pair = spec.pair ?? (Array.isArray(spec) ? spec : [spec, spec]);
    const row = { name };
    for (const [i, theme] of ["light", "dark"].entries()) {
      const src = pair[i];
      const r = resolve(src, spec.themes?.[i] ?? theme);
      if (spec.themes) r.from = `${spec.themes[i]} ${r.from}: ${spec.note}`;
      out[theme][name] = r.value;
      row[theme] = r;
    }
    rows.push(row);
  }
  return { css: out, rows };
}

// --- Contrast checks the ticket names ---------------------------------------------------------------------------
// Measured as a P3 screen draws it: gamma-encoded P3, composited over what's behind, then true luminance.
function rgbOf(value, over) {
  const m = value.match(/^oklch\(([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)$/);
  if (!m) return null;
  const rgb = oklchToP3([Number(m[1]), Number(m[2]), Number(m[3])]);
  const a = m[4] === undefined ? 1 : Number(m[4]);
  return a === 1 ? rgb : rgb.map((c, i) => c * a + over[i] * (1 - a));
}
function checks(palette) {
  const result = {};
  for (const theme of ["light", "dark"]) {
    const v = palette[theme];
    const page = rgbOf(v["--background"]);
    const card = rgbOf(v["--card"]);
    const pairs = [
      ["Text on its fill (primary button)", "--primary-foreground", "--primary"],
      ["Link and focus on the card", "--lane-link-ink", "--card"],
      ["Link and focus on the page", "--lane-link-ink", "--background"],
      ["Fill against the page (edge needed under 3:1)", "--primary", "--background"],
      ["Fill against the card", "--primary", "--card"],
      ["Body text on the card", "--foreground", "--card"],
      ["Muted text on the card", "--lane-text-muted", "--card"],
      ["Muted text on the muted surface", "--lane-text-muted", "--lane-surface-muted"],
      ["Warning as text on the card", "--lane-warning", "--card"],
      ["Warning as text on the page", "--lane-warning", "--background"],
      ["Warning words (ink) on the card", "--lane-warning-ink", "--card"],
      ["Success as text on the card", "--lane-success", "--card"],
      ["Destructive as text on the card", "--destructive", "--card"],
      ["Text on the destructive fill", "--destructive-foreground", "--destructive"],
      ["Info as text on the card", "--lane-info", "--card"],
    ];
    result[theme] = pairs.map(([label, fg, bg]) => {
      const back = rgbOf(v[bg], card) ?? card;
      const fore = rgbOf(v[fg], back);
      return { label, fg, bg, ratio: round(ratioP3(fore, back), 2) };
    });
    for (const tone of ["teal", "sky", "orchid", "violet", "rose", "amber", "green"]) {
      const t = rgbOf(v[`--lane-tone-${tone}`]);
      result[theme].push({
        label: `Tone ${tone} as text on the card`,
        fg: `--lane-tone-${tone}`,
        bg: "--card",
        ratio: round(ratioP3(t, card), 2),
      });
    }
    const hue = (name) => Number(v[name].match(/oklch\([\d.]+ [\d.]+ ([\d.]+)/)[1]);
    result[theme].push({
      label: "Warning hue minus primary hue (degrees, at least 30)",
      value: round(hue("--lane-warning") - HUE, 1),
    });
    void page;
  }
  return result;
}

// --- Sanity: the maths reproduces the library's own RGB within a byte or two -----------------------------------
let worst = 0;
for (const theme of ["light", "dark"])
  for (const [token, raw] of Object.entries(library[theme].base.LCH)) {
    if (!token.startsWith("color.") || !/^lch\([\d.]+% [\d.]+ [\d.]+(?: \/ 1)?\)$/.test(raw)) continue;
    const hex = library[theme].base.RGB[token];
    if (!/^#[0-9a-f]{6}$/.test(hex)) continue;
    const mine = oklchToSrgb(lchToOklch(parseLch(raw).lch));
    worst = Math.max(worst, ...mine.map((c, i) => Math.abs(c * 255 - hexToRgb(hex)[i] * 255)));
  }

const variants = { peach: build("peach"), ink: build("ink"), mixed: build("mixed"), deep: build("deep") };
const palettes = Object.fromEntries(Object.entries(variants).map(([k, v]) => [k, { ...v.css, checks: checks(v.css) }]));
for (const [k, p] of Object.entries(palettes))
  for (const theme of ["light", "dark"])
    for (const [name, value] of Object.entries(p[theme])) {
      const m = value.match(/^oklch\(([\d.]+) ([\d.]+) ([\d.]+)/);
      if (m && !inP3([Number(m[1]), Number(m[2]), Number(m[3])], 0.004))
        throw new Error(`${k} ${theme} ${name} ${value} is outside P3`);
    }
writeFileSync("src/app/proto-colours/palettes.json", `${JSON.stringify(palettes, null, 2)}\n`);

const md = [
  "# PROTOTYPE (#617): where each colour came from",
  "",
  "Draft of the provenance table, generated by `scripts/proto-617/palette.mjs` from the token library's `themes/light.json`",
  "and `themes/dark.json` (2x density). Each value is the library's own Display P3 value converted to oklch (CSS Color 4 maths);",
  `derived colours are fitted to P3 by lowering chroma. The LCH converter reproduces the library's RGB within ${worst.toFixed(1)} of a byte.`,
  "",
  "Palette shown: ink, the pick (Nikhil, 2026-12-14): peach, with near-black / near-white buttons and controls.",
  "",
  "| Lane name | Light | Light source | Dark | Dark source |",
  "| --- | --- | --- | --- | --- |",
  ...variants.ink.rows.map(
    (r) => `| \`${r.name}\` | \`${r.light.value}\` | ${r.light.from} | \`${r.dark.value}\` | ${r.dark.from} |`,
  ),
  "",
].join("\n");
if (process.argv[3]) writeFileSync(join(process.argv[3], "MAPPING.md"), md);

console.log(`Converter matches the library's RGB within ${worst.toFixed(2)} of a byte.`);
for (const [k, p] of Object.entries(palettes))
  for (const theme of ["light", "dark"])
    for (const c of p.checks[theme]) console.log(`${k} ${theme}: ${c.label}: ${c.ratio ?? c.value}`);
