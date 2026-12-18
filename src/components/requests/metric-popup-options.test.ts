import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { MetricChoice } from "@/lib/metric-definition-rules";
import { STANDARD_METRICS, standardMetricsMatching, standardMetricsOf } from "@/lib/standard-metrics";
import {
  activeMetricNamed,
  addRowName,
  inlineAddName,
  MetricOptionList,
  metricPickerOptions,
} from "./metric-popup-options";
import { MetricPopupList } from "./metric-popup-list";
import type { MetricLibrary } from "./use-metric-library";

// #198: the metric popup (#526) offers the Metrics library.
const choice = (over: Partial<MetricChoice>): MetricChoice => ({
  id: "id",
  name: "Name",
  unit: "count",
  link: null,
  howCounted: null,
  archived: false,
  ...over,
});
const SIGNUPS = choice({
  id: "a",
  name: "Signups",
  unit: "count",
  link: "https://analytics.example.test/signups",
  howCounted: "New accounts created in the window.",
});
const SIGNUP_RATE = choice({ id: "b", name: "Signup completion rate", unit: "percent" });
const CSAT = choice({ id: "c", name: "Customer satisfaction", unit: "percent" });
const OLD = choice({ id: "d", name: "Old signups", archived: true });
const library = [CSAT, OLD, SIGNUP_RATE, SIGNUPS];
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();

describe("filtering the library as you type", () => {
  it("matches the plain text of the name anywhere, ignoring case and extra spaces", () => {
    expect(metricPickerOptions(library, "", null).map((c) => c.name)).toEqual([
      "Customer satisfaction",
      "Signup completion rate",
      "Signups",
    ]);
    expect(metricPickerOptions(library, "  SIGNUP ", null).map((c) => c.name)).toEqual([
      "Signup completion rate",
      "Signups",
    ]);
    expect(metricPickerOptions(library, "completion   rate", null).map((c) => c.name)).toEqual([
      "Signup completion rate",
    ]);
  });

  it("doesn't guess at similar names", () => {
    expect(metricPickerOptions(library, "sign-ups", null)).toEqual([]);
    expect(metricPickerOptions(library, "CSAT", null)).toEqual([]);
  });

  it("never offers an archived definition, except the one already selected", () => {
    expect(metricPickerOptions(library, "signups", null).map((c) => c.id)).toEqual(["a"]);
    expect(metricPickerOptions(library, "signups", "d").map((c) => c.id)).toEqual(["d", "a"]);
  });
});

describe("the options", () => {
  const render = (props: Partial<Parameters<typeof MetricOptionList>[0]> = {}) =>
    renderToStaticMarkup(
      createElement(MetricOptionList, {
        id: "metric",
        options: [SIGNUPS, SIGNUP_RATE],
        selectedId: "a",
        highlighted: null,
        onPick: () => {},
        onHighlight: () => {},
        ...props,
      }),
    );
  const rows = (html: string) => html.match(/<li[^>]*role="option"[\s\S]*?<\/li>/g) ?? [];

  // #526 (#492): each row shows the name and the unit, with how it's counted on the line under the name.
  it("shows each metric's name, unit and counting line, and never its link", () => {
    const html = render();
    const [first = "", second = ""] = rows(html);
    expect(first).toContain('aria-selected="true"');
    expect(first).toMatch(/aria-label="Signups"/);
    expect(text(first)).toBe("Signups New accounts created in the window. Count");
    expect(text(second)).toBe("Signup completion rate Percentage");
    expect(html).not.toContain(SIGNUPS.link);
    expect(text(html)).not.toContain("No link yet");
  });

  it("marks an archived definition the Request already uses", () => {
    expect(render({ options: [OLD], selectedId: "d" })).toMatch(/aria-label="Old signups, archived"/);
  });

  // Focus stays in the search (#492), so the list marks one row to pick with Enter instead of moving focus.
  it("highlights one row: the one asked for, else the selected metric, else the first", () => {
    const marked = (html: string) => rows(html).filter((row) => row.includes("data-highlighted"));
    expect(marked(render({ selectedId: "b" }))).toHaveLength(1);
    expect(marked(render({ selectedId: "b" }))[0]).toContain('aria-label="Signup completion rate"');
    expect(marked(render({ selectedId: null }))[0]).toContain('aria-label="Signups"');
    expect(marked(render({ selectedId: "b", highlighted: "a" }))[0]).toContain('aria-label="Signups"');
    expect(text(marked(render({ options: [], addName: "Another metric" }))[0] ?? "")).toBe(
      "Add “Another metric” to the Metrics library",
    );
  });

  // #525: the Pass/fail check is its own Goal card, so the picker lists only Metric definitions.
  it("never offers the Pass/fail check, whatever is typed or offered", () => {
    // The props that used to add it are passed on purpose: the list has no way to show it any more.
    const old = { passFail: true, passFailSelected: true } as never;
    for (const html of [render(old), render({ ...(old as object), options: [], addName: "pass" })]) {
      expect(html).not.toMatch(/aria-label="Pass\/fail check"/);
      expect(text(html)).not.toMatch(/^Pass\/fail check$| Pass\/fail check /);
    }
  });

  it("offers to add what's typed to the Metrics library as the last row (#199, #526)", () => {
    expect(rows(render({ addName: "Checkout completions" })).map(text)).toEqual([
      "Signups New accounts created in the window. Count",
      "Signup completion rate Percentage",
      "Add “Checkout completions” to the Metrics library",
    ]);
    expect(render()).not.toContain("to the Metrics library");
  });

  // #529: Standard metrics come after the workspace's own, in a group with its note, and "Add 'X'" stays last.
  it("lists the Standard metrics it is given after the library, in a group with its note", () => {
    const html = render({
      standards: standardMetricsOf(["time_on_task", "csat"]),
      addName: "Checkout completions",
    });
    expect(rows(html).map(text)).toEqual([
      "Signups New accounts created in the window. Count",
      "Signup completion rate Percentage",
      "Time on task How long a task takes, start to finish. Time",
      "CSAT How many people answer 4 or 5 to “How satisfied are you?” Percentage",
      "Add “Checkout completions” to the Metrics library",
    ]);
    const group = html.match(/<li[^>]*role="group"[\s\S]*<\/ul><\/li>/)?.[0] ?? "";
    expect(text(group)).toMatch(/^Standard metrics Answer one question to add Time on task .* CSAT /);
    expect(group).toMatch(/aria-label="Time on task"/);
    expect(render({ standards: [] })).not.toContain("Standard metrics");
  });

  it("matches Standard metrics by name or line as the library is filtered", () => {
    const names = (query: string) => standardMetricsMatching(STANDARD_METRICS, query).map((metric) => metric.name);
    expect(names("")).toHaveLength(7);
    expect(names("  RETENTION ")).toEqual(["Retention rate"]);
    expect(names("feature")).toEqual(["Feature adoption rate"]);
    expect(names("satisfied")).toEqual(["CSAT"]);
    expect(names("refunds requested")).toEqual([]);
  });
});

// #199: a metric that isn't in the library is added from the picker.
describe("what inline add offers to add", () => {
  it("is the typed name, tidied, when no active definition matches it", () => {
    expect(inlineAddName(library, "  Checkout   completions ")).toBe("Checkout completions");
  });

  // #285 (C11): "Add …" only when nothing in the library matches, so nobody adds a near-copy of a metric they can see.
  it("is nothing while an active definition matches what's typed, even in part", () => {
    expect(inlineAddName(library, "Signup")).toBeNull();
    expect(inlineAddName(library, "completion")).toBeNull();
    expect(inlineAddName(library, "satisfaction  ")).toBeNull();
  });

  it("is nothing while nothing is typed, or when an active definition has exactly that name", () => {
    expect(inlineAddName(library, "   ")).toBeNull();
    expect(inlineAddName(library, "signups")).toBeNull();
    expect(inlineAddName(library, " CUSTOMER   satisfaction")).toBeNull();
  });

  it("is the name when only an archived definition has it", () => {
    expect(inlineAddName(library, "Old signups")).toBe("Old signups");
  });

  // #526 (story 25): Viewers and Guests see the list with no way to add; since 2026-12-12 Members add only Standard
  // metrics, so "Add 'X'" is an Admin's. The server says who can (canCreateMetrics).
  it("is offered only to someone who can create metrics, once the library has loaded", () => {
    const ready = { status: "ready" as const, metrics: library, canCreateMetrics: true };
    expect(addRowName(ready, "Checkout completions")).toBe("Checkout completions");
    expect(addRowName({ ...ready, canCreateMetrics: false }, "Checkout completions")).toBeNull();
    expect(addRowName({ ...ready, status: "loading" }, "Checkout completions")).toBeNull();
    expect(addRowName(ready, "signup")).toBeNull();
  });

  it("finds the active definition that already has a name, so it is offered instead", () => {
    expect(activeMetricNamed(library, "signups ")).toBe(SIGNUPS);
    expect(activeMetricNamed(library, "Old signups")).toBeNull();
  });
});

// #666 (spec #660): everyone reads the Metrics library, so the popup's footer links every role to it.
describe("the popup's footer", () => {
  const popup = (over: Partial<MetricLibrary>) =>
    renderToStaticMarkup(
      createElement(MetricPopupList, {
        library: {
          status: "ready",
          metrics: library,
          saved: [],
          canCreateMetrics: false,
          standardMetrics: [],
          error: null,
          reload: () => {},
          add: async () => ({ error: "unused" }),
          addStandard: async () => ({ error: "unused" }),
          ...over,
        },
        query: "",
        onQueryChange: () => {},
        selectedId: null,
        guardrail: false,
        searchRef: { current: null },
        onPick: () => {},
        onStandard: () => {},
        onAdd: () => {},
      }),
    );

  it("counts the library and links to it for someone who can't add to it, a Viewer included", () => {
    const html = popup({});
    expect(text(html)).toContain("3 in the Metrics library");
    expect(html).toMatch(/<a[^>]*href="\/settings\/metrics"[^>]*target="_blank"[^>]*>Metrics library/);
  });
});
