import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { MetricUnit } from "@/lib/metric-definition-rules";
import { GuidedMetricForm } from "./guided-metric-form";

// #528: Add metric opens on one page, on its four question cards, with "Add metric" as its only save.
const render = (unit?: MetricUnit) =>
  renderToStaticMarkup(
    createElement(GuidedMetricForm, {
      initialName: "Refunds requested",
      unit,
      onSubmit: async () => ({ ok: true as const }),
      onCancel: () => {},
    }),
  );
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("the one-page Add", () => {
  it("opens on the four questions, their examples in words, with Cancel and Add metric", () => {
    const page = text(render());
    for (const words of [
      "How many finish? 60 of 100 people who open checkout go on to pay. That’s 60%.",
      "What share of a group? 10 of 100 checkout attempts show an error. That’s 10%.",
      "How many times? 60 orders are placed in a week.",
      "How long? Checkout takes 2 minutes, from opening it to paying.",
    ])
      expect(page).toContain(words);
    expect(render().match(/role="radio"/g)).toHaveLength(4);
    expect(page).toContain("Cancel Add metric");
    expect(page).not.toMatch(/→|Continue|Step 1|Add and pick/);
  });

  it("offers only the questions that measure in a metric's unit", () => {
    expect(render("count").match(/role="radio"/g)).toHaveLength(1);
    expect(text(render("count"))).toContain("How many times?");
    expect(render("percent").match(/role="radio"/g)).toHaveLength(2);
  });
});
