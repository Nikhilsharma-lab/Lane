// PROTOTYPE (#618), throwaway: reads the token library's size and spacing records and writes the candidate size sets
// and spacing scales for Lane's names, each value with the library record it came from. Usage:
//   node scripts/proto-618/sizes.mjs <library folder> <out.json>
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [library, out] = process.argv.slice(2);

function csv(file) {
  const text = readFileSync(join(library, file), "utf8").replace(/^﻿/, "");
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') (cell += '"'), i++;
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") row.push(cell), (cell = "");
    else if (ch === "\n") row.push(cell), rows.push(row), (row = []), (cell = "");
    else if (ch !== "\r") cell += ch;
  }
  if (cell || row.length) row.push(cell), rows.push(row);
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
}

const tokens = new Map(csv("tokens.csv").map((r) => [r.name, r.light]));
const take = (record) => {
  const value = tokens.get(record);
  if (!value) throw new Error(`No record ${record}`);
  return { value, source: record };
};
// A pair of library values joined into one Lane value, such as a padding shorthand.
const join2 = (a, b, fmt) => ({ value: fmt(tokens.get(a), tokens.get(b)), source: `${a} + ${b}` });

// Lane's names today, read from the theme file so "Current" is never typed by hand.
const theme = readFileSync("src/styles/theme.css", "utf8");
const NAMES = [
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
  "--lane-size-inner-xlarge",
  "--lane-menu-row-height",
  "--lane-menu-padding",
  "--lane-menu-item-padding",
  "--lane-toolbar-icon-size",
  "--lane-checkbox-size",
];
const current = Object.fromEntries(
  NAMES.map((n) => [n, theme.match(new RegExp(`${n}:\\s*([^;]+);`))?.[1].trim() ?? "?"]),
);

// Standard: the library's "normal" control family (32px buttons and fields), its sidebar, list and menu rows.
const standard = {
  "--lane-control-height-sm": take("component.button.small.height"),
  "--lane-control-height-md": take("component.button.normal.height"),
  "--lane-control-height-lg": take("component.button.large.height"),
  "--lane-button-padding-sm": take("component.button.small.paddingLeft"),
  "--lane-button-padding-md": take("component.button.normal.paddingLeft"),
  "--lane-button-padding-lg": take("component.button.large.paddingLeft"),
  "--lane-textarea-padding": join2(
    "component.input.base.paddingBlock",
    "component.input.base.paddingInline",
    (a, b) => `${a} ${b}`,
  ),
  "--lane-sidebar-row-height": take("layout.sidebar.itemHeight"),
  "--lane-header-height": take("layout.app.mainHeaderHeight"),
  "--lane-table-head-height": take("layout.app.listHeaderHeight"),
  "--lane-size-inner-xlarge": take("layout.app.listIssueRowHeight"),
  "--lane-menu-row-height": take("layout.menu.itemHeight"),
  "--lane-menu-padding": take("layout.menu.listPadding"),
  "--lane-menu-item-padding": join2(
    "layout.menu.itemPaddingLeft",
    "layout.menu.itemPaddingRight",
    (l, r) => `0 ${r} 0 ${l}`,
  ),
  "--lane-toolbar-icon-size": take("component.button.normal.circle.width"),
  "--lane-checkbox-size": take("component.checkbox.regular.width"),
};
// Compact: one control step down, the library's "medium" family (28px buttons and fields, its control-area height).
const compact = {
  ...standard,
  "--lane-control-height-sm": take("component.button.small.height"),
  "--lane-control-height-md": take("component.button.medium.height"),
  "--lane-control-height-lg": take("component.button.normal.height"),
  "--lane-button-padding-sm": take("component.button.small.paddingLeft"),
  "--lane-button-padding-md": take("component.button.medium.paddingLeft"),
  "--lane-button-padding-lg": take("component.button.normal.paddingLeft"),
  "--lane-menu-row-height": take("component.select.option.medium.height"),
  "--lane-toolbar-icon-size": take("component.button.medium.circle.width"),
};
// Touch: the library's own touch records, for phones and tablets (pointer: coarse).
const touch = {
  standard: {
    "--lane-control-height-sm": take("component.button.small.touch.height"),
    "--lane-control-height-md": take("component.button.normal.touch.height"),
    "--lane-control-height-lg": take("component.button.large.height"),
    "--lane-sidebar-row-height": take("layout.sidebar.pureTouchItemHeight"),
    "--lane-toolbar-icon-size": take("component.button.normal.touch.circle.width"),
  },
  compact: {
    "--lane-control-height-sm": take("component.button.small.touch.height"),
    "--lane-control-height-md": take("component.button.medium.touch.height"),
    "--lane-control-height-lg": take("component.button.normal.touch.height"),
    "--lane-sidebar-row-height": take("layout.sidebar.pureTouchItemHeight"),
    "--lane-toolbar-icon-size": take("component.button.medium.touch.circle.width"),
  },
};

// Spacing. The library has no scale: count every padding, margin, gap and inset value its stylesheets declare,
// weighted by how often each declaration is used.
const SPACE = /^(padding|margin|gap|row-gap|column-gap|inset)/;
const weights = new Map();
for (const r of csv("audit/literals.csv")) {
  if (!SPACE.test(r.property)) continue;
  for (const m of r.value.matchAll(/(?<![\w.-])-?(\d*\.?\d+)px/g)) {
    const px = Number(m[1]);
    if (px) weights.set(px, (weights.get(px) ?? 0) + Number(r.count || 1));
  }
}
const frequencies = [...weights].sort((a, b) => a[0] - b[0]);
// The rule: even whole pixels used at least 25 times; above 40px, multiples of 8 used at least 7 times.
// Odd values (1, 3, 5, 7…) are optical nudges beside borders and icons, not spacing.
const kept = frequencies
  .filter(([px, n]) => Number.isInteger(px) && px % 2 === 0 && (px <= 40 ? n >= 25 : px % 8 === 0 && n >= 7))
  .map(([px]) => px);
const dropped = frequencies.filter(([px]) => !kept.includes(px)).map(([px, n]) => [px, n]);

// Lane's names and today's values. --space-1 stays 4px in every scale: Lane multiplies it in 624 calc()s,
// heights included, so it is a unit, not a step.
const STEPS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24];
const today = Object.fromEntries(STEPS.map((s) => [s, s * 4]));
const at = (i) => kept[Math.max(0, Math.min(kept.length - 1, i))];
const down = (px, n) => at(kept.indexOf(nearest(px)) - n);
function nearest(px) {
  return kept.reduce((best, k) => (Math.abs(k - px) < Math.abs(best - px) ? k : best), kept[0]);
}
const scale = (fn) => Object.fromEntries(STEPS.map((s) => [s, s === 1 ? 4 : fn(today[s], s)]));
const scales = {
  // Grid: each step at the library's nearest kept value. Where Lane and the library agree, nothing moves.
  grid: scale((px) => nearest(px)),
  // Snug: the steps inside controls and rows (8–20px) one kept value down; page gaps stay.
  snug: scale((px, s) => (s <= 5 ? down(px, 1) : nearest(px))),
  // Tight: every step one kept value down.
  tight: scale((px) => down(px, 1)),
};

const result = { current, standard, compact, touch, spacing: { frequencies, kept, dropped, today, scales } };
writeFileSync(out, JSON.stringify(result, null, 2) + "\n");
console.log(
  `Kept ${kept.join(", ")}px. Grid: ${Object.values(scales.grid).join(" ")}. Snug: ${Object.values(scales.snug).join(" ")}. Tight: ${Object.values(scales.tight).join(" ")}.`,
);
