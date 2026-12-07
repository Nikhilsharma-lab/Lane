import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AddMetricStart } from "./add-metric-start";

// #529 (variant D of #495): Settings → Metrics' Add metric opens on the seven Standard metrics, then "Describe your own".
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

describe("Add metric in Settings → Metrics", () => {
  it("opens on the seven Standard metrics, each with its line, then Describe your own, and Cancel", () => {
    const html = renderToStaticMarkup(
      createElement(AddMetricStart, { onSubmit: async () => ({ ok: true as const }), onCancel: () => {} }),
    );
    const buttons = (html.match(/<button[\s\S]*?<\/button>/g) ?? []).map(text);
    expect(text(html)).toMatch(/^Pick the closest standard metric, or describe your own\. /);
    expect(buttons).toEqual([
      "Task completion rate How many people who start a task finish it.",
      "Time on task How long a task takes, start to finish.",
      "Error rate How many attempts at a task hit an error.",
      "Conversion rate How many people who reach one step go on to the next.",
      "Feature adoption rate How many active people use a feature.",
      "CSAT How many people answer 4 or 5 to “How satisfied are you?”",
      "Retention rate How many new people come back after a set number of days.",
      "Describe your own A few questions about what to count.",
      "Cancel",
    ]);
  });
});
