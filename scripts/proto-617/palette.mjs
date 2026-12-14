// PROTOTYPE (#617), throwaway: turns Nikhil's local token library into candidate values for every colour name in
// src/styles/theme.css, in oklch, and writes them for the colour picker route. Lives on prototype/617-colours only.
// Usage: node scripts/proto-617/palette.mjs <token library folder> [notes folder]
// Writes src/app/proto-colours/palettes.json, and MAPPING.md (the draft provenance table) into the folder given as the second
// argument (the run script uses its notes folder outside the repo; the table is too long to commit).
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2];
if (!dir) throw new Error("Pass the token library folder.");
const lib = (theme) => JSON.parse(readFileSync(join(dir, "themes", `${theme}.json`), "utf8")).values["2x"];
const library = { light: lib("light"), dark: lib("dark") };

// --- Colour maths (CSS Color 4) ---------------------------------------------------------------------------------
const mul = (m, v) => m.map((row) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]);
const D50 = [0.3457 / 0.3585, 1, (1 - 0.3457 - 0.3585) / 0.3585];
const D50_TO_D65 = [
  [0.955473421488075, -0.02309845494876471, 0.06325924320057072],
  [-0.0283697093338637, 1.0099953980813041, 0.021041441191917323],
  [0.012314014864481998, -0.020507649298898964, 1.330365926242124],
];
const XYZ_TO_LMS = [
  [0.819022437996703, 0.3619062600528904, -0.1288737815209879],
  [0.0329836539323885, 0.9292868615863434, 0.0361446663506424],
  [0.0481771893596242, 0.2642395317527308, 0.6335478284694309],
];
const LMS_TO_OKLAB = [
  [0.210454268309314, 0.7936177747023054, -0.0040720430116193],
  [1.9779985324311684, -2.42859224204858, 0.450593709617411],
  [0.0259040424655478, 0.7827717124575296, -0.8086757549230774],
];
const K = 24389 / 27;
const E = 216 / 24389;
function lchToOklch([L, C, H]) {
  const a = C * Math.cos((H * Math.PI) / 180);
  const b = C * Math.sin((H * Math.PI) / 180);
  const fy = (L + 16) / 116;
  const fx = fy + a / 500;
  const fz = fy - b / 200;
  const xyz50 = [
    (fx ** 3 > E ? fx ** 3 : (116 * fx - 16) / K) * D50[0],
    (L > K * E ? fy ** 3 : L / K) * D50[1],
    (fz ** 3 > E ? fz ** 3 : (116 * fz - 16) / K) * D50[2],
  ];
  const [l, m, s] = mul(XYZ_TO_LMS, mul(D50_TO_D65, xyz50)).map(Math.cbrt);
  const [ol, oa, ob] = mul(LMS_TO_OKLAB, [l, m, s]);
  const oc = Math.hypot(oa, ob);
  return [ol, oc, oc < 0.0004 ? 0 : ((Math.atan2(ob, oa) * 180) / Math.PI + 360) % 360];
}
function oklchToSrgb([L, C, H]) {
  const a = C * Math.cos((H * Math.PI) / 180);
  const b = C * Math.sin((H * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return lin.map((c) => {
    const v = Math.min(1, Math.max(0, c));
    return v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
  });
}
function srgbToOklch(rgb) {
  const lin = rgb.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const l = Math.cbrt(0.4122214708 * lin[0] + 0.5363325363 * lin[1] + 0.0514459929 * lin[2]);
  const m = Math.cbrt(0.2119034982 * lin[0] + 0.6806995451 * lin[1] + 0.1073969566 * lin[2]);
  const s = Math.cbrt(0.0883024619 * lin[0] + 0.2817188376 * lin[1] + 0.6299787005 * lin[2]);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const b = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(a, b), ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360];
}
const hexToRgb = (hex) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255);
const luminance = (rgb) =>
  rgb
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const round = (n, p) => Number(n.toFixed(p));
const css = ([L, C, H], alpha = 1) =>
  `oklch(${round(L, 3)} ${round(C, 3)} ${round(H, 1)}${alpha < 1 ? ` / ${round(alpha, 3)}` : ""})`;
const parseLch = (value) => {
  const m = value.match(/^lch\(([\d.]+)% ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)$/);
  if (!m) throw new Error(`Not a plain lch() colour: ${value}`);
  return { lch: [Number(m[1]), Number(m[2]), Number(m[3])], alpha: m[4] === undefined ? 1 : Number(m[4]) };
};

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
    const ok = lchToOklch(ORCHID[theme]);
    return {
      value: css(ok),
      from: `derived: lch(${ORCHID[theme].join(" ")}), the library's ${theme === "light" ? "Bg" : "Text"} rule at hue 338.7`,
    };
  }
  const raw = library[theme][src.surface].LCH[src.token];
  const rgb = library[theme][src.surface].RGB[src.token];
  const { lch, alpha } = parseLch(raw);
  let ok = lchToOklch(lch);
  let note = "";
  if (src.rehue) {
    ok = [ok[0], ok[1], HUE];
    note = ", re-hued to the primary";
  }
  return {
    value: css(ok, alpha),
    from: `${src.surface}.${src.token.slice(6)} ${raw} ${rgb}${note}`,
    lib: { surface: src.surface, token: src.token, lch: raw, rgb },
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

function build(variant) {
  const out = { light: {}, dark: {} };
  const rows = [];
  const entries = { ...Object.fromEntries(Object.entries(MAP).map(([k, v]) => [k, v])), ...primaryNames(variant) };
  for (const [name, spec] of Object.entries(entries)) {
    const pair = Array.isArray(spec) ? spec : [spec, spec];
    const row = { name };
    for (const [i, theme] of ["light", "dark"].entries()) {
      const src = pair[i];
      const r = resolve(src, theme);
      if (src.rehue96) {
        const m = r.value.match(/^oklch\(([\d.]+) ([\d.]+) ([\d.]+)(.*)\)$/);
        r.value = `oklch(${m[1]} ${m[2]} ${WARN_HUE}${m[4]})`;
        r.from += `, hue moved to ${WARN_HUE}`;
      }
      out[theme][name] = r.value;
      row[theme] = r;
    }
    rows.push(row);
  }
  return { css: out, rows };
}

// --- Contrast checks the ticket names ---------------------------------------------------------------------------
function rgbOf(value, over) {
  const m = value.match(/^oklch\(([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)$/);
  if (!m) return null;
  const rgb = oklchToSrgb([Number(m[1]), Number(m[2]), Number(m[3])]);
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
      return { label, fg, bg, ratio: round(ratio(fore, back), 2) };
    });
    for (const tone of ["teal", "sky", "orchid", "violet", "rose", "amber", "green"]) {
      const t = rgbOf(v[`--lane-tone-${tone}`]);
      result[theme].push({
        label: `Tone ${tone} as text on the card`,
        fg: `--lane-tone-${tone}`,
        bg: "--card",
        ratio: round(ratio(t, card), 2),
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

const variants = { peach: build("peach"), mixed: build("mixed"), deep: build("deep") };
const palettes = Object.fromEntries(Object.entries(variants).map(([k, v]) => [k, { ...v.css, checks: checks(v.css) }]));
writeFileSync("src/app/proto-colours/palettes.json", `${JSON.stringify(palettes, null, 2)}\n`);

const md = [
  "# PROTOTYPE (#617): where each colour came from",
  "",
  "Draft of the provenance table, generated by `scripts/proto-617/palette.mjs` from the token library's `themes/light.json`",
  "and `themes/dark.json` (2x density). Library LCH converted to oklch with CSS Color 4 maths; the converter reproduces",
  `the library's own RGB within ${worst.toFixed(1)} of a byte (the library truncates its RGB).`,
  "",
  "Variant shown: peach. Mixed and deep differ only in the light primary, its text and hover, and the accent for switches, checkboxes, radios and the info icon.",
  "",
  "| Lane name | Light | Light source | Dark | Dark source |",
  "| --- | --- | --- | --- | --- |",
  ...variants.peach.rows.map(
    (r) => `| \`${r.name}\` | \`${r.light.value}\` | ${r.light.from} | \`${r.dark.value}\` | ${r.dark.from} |`,
  ),
  "",
].join("\n");
if (process.argv[3]) writeFileSync(join(process.argv[3], "MAPPING.md"), md);

console.log(`Converter matches the library's RGB within ${worst.toFixed(2)} of a byte.`);
for (const [k, p] of Object.entries(palettes))
  for (const theme of ["light", "dark"])
    for (const c of p.checks[theme]) console.log(`${k} ${theme}: ${c.label}: ${c.ratio ?? c.value}`);
