import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// #575: the composer's Description is three lines tall (`.composer .description`). The plain Textarea's focus and
// invalid states also set `min-height: auto`, at the same specificity, so whichever stylesheet loaded last decided.
// When the Textarea's came last, a one-line Description shrank while it had focus and grew back as focus left it:
// pressing a Goal card moved the cards about 44 px down between the press and the release, and the click was lost.
const css = (file: string) => readFileSync(join(process.cwd(), file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const rulesFor = (source: string, selector: string) =>
  [...source.matchAll(/([^{}]+)\{([^}]*)\}/g)]
    .filter(([, selectors]) => selectors.split(",").some((one) => one.trim() === selector))
    .map(([, , body]) => body);
const SIZE = /(?:^|;)\s*(?:min-height|height|max-height|padding)\s*:/;

describe("the composer's Description", () => {
  it("is three lines tall to start", () => {
    const [description] = rulesFor(css("src/app/(app)/intake/intake-form.module.css"), ".composer .description");
    expect(description).toMatch(/min-height:\s*calc\(var\(--lane-line-unit\) \* 3\)/);
  });

  it("keeps its size while focused or refused, whichever stylesheet loads last", () => {
    const textarea = css("src/components/arc/textarea/textarea.module.css");
    for (const state of [".plain:focus-visible", '.plain[aria-invalid="true"]']) {
      const rules = rulesFor(textarea, state);
      expect(rules.length, state).toBeGreaterThan(0);
      for (const body of rules) expect(body, state).not.toMatch(SIZE);
    }
  });
});
