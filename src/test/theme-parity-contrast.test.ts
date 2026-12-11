import { describe, expect, it } from "vitest";
import { contrastRatio } from "../../e2e/theme-parity/contrast";

// Spec #87 Part 2 (#93): the parity test reads painted colours as oklab() strings and checks
// the dark sign-in link against body text by WCAG contrast.
describe("contrastRatio", () => {
  it("measures black on white as 21:1 either way round", () => {
    expect(contrastRatio("oklab(0 0 0)", "oklab(1 0 0)")).toBeCloseTo(21, 2);
    expect(contrastRatio("oklab(1 0 0)", "oklab(0 0 0)")).toBeCloseTo(21, 2);
  });

  it("measures #777777 on white just under the 4.5:1 body-text minimum", () => {
    expect(contrastRatio("oklab(0.5693 0 0)", "oklab(1 0 0)")).toBeCloseTo(4.48, 2);
  });

  it("lays a see-through text colour over its background first", () => {
    // Black at half strength over white paints mid grey (#808080), about 3.98:1, not black's 21:1.
    expect(contrastRatio("oklab(0 0 0 / 0.5)", "oklab(1 0 0)")).toBeCloseTo(3.98, 1);
  });

  it("reads lab() and lch(), which a production build paints oklch() as (#551)", () => {
    expect(contrastRatio("lab(0 0 0)", "lab(100 0 0)")).toBeCloseTo(21, 2);
    // CSS Color 4's D50 Lab for #0000ff, as lab() and as lch(), against white: the same as the hex.
    const blue = contrastRatio("#0000ff", "#ffffff");
    expect(contrastRatio("lab(29.5683 68.2874 -112.0294)", "lab(100 0 0)")).toBeCloseTo(blue, 2);
    expect(contrastRatio("lch(29.5683 131.2014 301.3684)", "lab(100 0 0)")).toBeCloseTo(blue, 2);
  });

  it("refuses a value that is not a painted oklab colour", () => {
    expect(() => contrastRatio("red", "oklab(1 0 0)")).toThrow(/oklab/);
  });
});
