import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { standardMetric, type StandardMetricKey } from "@/lib/standard-metrics";
import { StandardMetricForm } from "./standard-metric-form";

// #529: picking a Standard metric asks its question (two for Conversion rate), suggests a name, and saves with Add metric.
const render = (key: StandardMetricKey) =>
  renderToStaticMarkup(
    createElement(StandardMetricForm, {
      metric: standardMetric(key),
      onSubmit: async () => ({ ok: true as const }),
      onCancel: () => {},
    }),
  );
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const textboxes = (html: string) => html.match(/<input/g) ?? [];

describe("a Standard metric's questions", () => {
  it("asks Which task?, with its example and hint, then the suggested name, Cancel and Add metric", () => {
    const html = render("task_completion");
    const page = text(html);
    expect(page).toContain("How many people who start a task finish it.");
    expect(page).toContain("Which task?");
    expect(html).toContain('placeholder="Checkout"');
    expect(page).toContain("Like checkout, or creating a project.");
    expect(page).toContain("Suggested from your answer. You can change it.");
    expect(page).toContain(
      "You don’t need any numbers yet. You’ll enter them on the Request. Lane doesn’t collect them for you.",
    );
    expect(page).toMatch(/Cancel Add metric\s*$/);
    expect(page).not.toMatch(/Back|Seconds/);
    expect(textboxes(html)).toHaveLength(2);
  });

  it("asks two questions for Conversion rate", () => {
    const page = text(render("conversion"));
    expect(page).toContain("First step");
    expect(page).toContain("Step you want them to reach");
    expect(textboxes(render("conversion"))).toHaveLength(3);
  });

  it("offers seconds or minutes for Time on task, minutes to start", () => {
    const html = render("time_on_task");
    expect(text(html)).toMatch(/Seconds Minutes/);
    expect(html).toMatch(/aria-pressed="true"[^>]*>(<[^>]+>)*Minutes/);
  });

  it("asks Retention rate for a number of days", () => {
    expect(render("retention")).toMatch(/inputMode="numeric"|inputmode="numeric"/);
    expect(text(render("retention"))).toContain("After how many days?");
  });

  // 2026-12-12: Settings → Metrics opens it from its own row's Add, so there is no list of Standard metrics to go back to.
  it("has no Back, in Settings or the popup", () => {
    expect(text(render("csat"))).toMatch(/ Cancel Add metric\s*$/);
    expect(text(render("csat"))).not.toContain("Back");
  });
});
