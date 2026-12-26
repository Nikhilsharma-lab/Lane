import type { Page } from "@playwright/test";

import type { Person } from "./role-workspace";

const THEMES = ["light", "dark"] as const;
const WIDTHS = [390, 768, 1024, 1440];

type Cell = {
  page: Page;
  role: string;
  theme: (typeof THEMES)[number];
  width: number;
  /** Saves `<out>/<role>-<theme>-<width>-<name>.png`. */
  shot: (name: string) => Promise<void>;
};

/**
 * A walk's grid (docs/agents/local-browser-checks.md §3): each person, in light and dark, at each width. `visit` gets
 * the page already themed and sized, signed in as that person, and goes where the walk looks. `out` is a folder
 * outside the repo. The window is tall, so a screenshot holds a whole reading column.
 */
export async function walkEach(
  people: Record<string, Person>,
  out: string,
  visit: (cell: Cell) => Promise<void>,
  {
    themes = THEMES,
    widths = WIDTHS,
    height = 2000,
  }: { themes?: readonly Cell["theme"][]; widths?: number[]; height?: number } = {},
) {
  for (const [role, { page }] of Object.entries(people))
    for (const theme of themes) {
      // The saved theme is the browser's own, so it needs a page of the app before it can be set.
      await page.goto("/");
      await page.evaluate((saved) => localStorage.setItem("theme", saved), theme);
      for (const width of widths) {
        await page.setViewportSize({ width, height });
        const shot = async (name: string) => {
          await page.screenshot({ path: `${out}/${role}-${theme}-${width}-${name}.png` });
        };
        await visit({ page, role, theme, width, shot });
      }
    }
}
