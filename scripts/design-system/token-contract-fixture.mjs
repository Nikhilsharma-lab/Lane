import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as tokenContract from "./token-contract.mjs";

// The one-theme-file contract (#90). Fixtures are whole mini repos so each rule is
// observed through the same entry point the theme switch turns on.
export const cleanTheme = `@import "tailwindcss";
@custom-variant dark (&:is(.dark *));
:root { --background: oklch(1 0 0); --foreground: oklch(0.1 0 0); --primary: oklch(0.525 0.12 157.5); --primary-foreground: oklch(0.98 0 0); --radius: 0.5rem; }
.dark { --background: oklch(0.19 0 0); --foreground: oklch(0.95 0 0); --primary: oklch(0.436 0.11 157.5); --primary-foreground: oklch(0.95 0 0); }
@theme inline { --color-background: var(--background); --radius-sm: calc(var(--radius) - 4px); }

/* Lane additions */
:root { --accent-ink: var(--primary); --hairline: oklch(0 0 0 / .081); --corner-lg: calc(var(--radius) * 4 / 3); --duration-standard: 200ms; }
.dark { --accent-ink: oklch(0.76 0.15 157.5); --hairline: oklch(1 0 0 / .075); }
`;
export const cleanBridge = `:root { --accent: var(--accent-ink); --border: var(--hairline); --radius-surface: var(--corner-lg); }
[data-ui-surface="floating"] { --border: var(--hairline); }
@theme inline { --radius-lg: var(--corner-lg); }
`;
export const cleanFoundation =
  ':root { --accent: #0562ef; --border: rgb(0 0 0 / .1); --background: #fff; --radius-surface: 12px; }\n:root[data-theme="dark"] { --accent: #6ba3ff; }\n';

export function themeFixture(overrides = {}) {
  const root = mkdtempSync(join(tmpdir(), "lane-theme-contract-"));
  const files = {
    "src/styles/theme.css": cleanTheme,
    "src/styles/theme-bridge.css": cleanBridge,
    "src/components/arc/foundation.css": cleanFoundation,
    "src/components/arc/motion-tokens.ts": "export const motionTokens = { duration: { standard: 0.2 } }\n",
    "src/components/row.module.css":
      ".row { color: var(--accent); padding: var(--space-2); border-radius: var(--radius-surface); }\n",
    "src/app/page.tsx": 'export default function Page() { return <div style={{ padding: "var(--space-3)" }} /> }\n',
    ...overrides,
  };
  for (const [file, contents] of Object.entries(files)) {
    if (contents === undefined) continue;
    mkdirSync(join(root, file, ".."), { recursive: true });
    writeFileSync(join(root, file), contents);
  }
  return root;
}
export function auditFixture(overrides) {
  const root = themeFixture(overrides);
  try {
    return tokenContract.auditThemeContract(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
