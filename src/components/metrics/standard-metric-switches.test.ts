import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AppMotionFeatures } from "@/components/motion/app-motion-features";
import type { StandardMetricKey } from "@/lib/standard-metrics";
import { StandardMetricSwitches } from "./standard-metric-switches";

// #531 (#510, variant A): Settings → Metrics' "Standard metrics" group, one switch per Standard metric, rendered as
// the signed-in app renders it, inside the strict LazyMotion boundary (Arc's Switch draws its thumb with `m.span`).
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
function render(switchedOff: StandardMetricKey[] = []) {
  // Motion refuses a full `motion.*` component only in a browser: the render is told it is in one.
  vi.stubGlobal("window", new EventTarget());
  try {
    return renderToStaticMarkup(
      createElement(
        AppMotionFeatures,
        null,
        createElement(StandardMetricSwitches, { switchedOff, onSwitch: async () => ({ ok: true as const }) }),
      ),
    );
  } finally {
    vi.unstubAllGlobals();
  }
}
const switches = (html: string) =>
  [...html.matchAll(/<button[^>]*role="switch"[^>]*>/g)].map((match) => ({
    name: /aria-label="([^"]*)"/.exec(match[0])?.[1],
    on: /aria-checked="(true|false)"/.exec(match[0])?.[1] === "true",
  }));

describe("Standard metric switches", () => {
  it("are a group labelled for the person alone, one row per Standard metric with its line, in the popup's order", () => {
    const html = render();
    expect(html).toMatch(/<section[^>]*aria-labelledby="standard-metrics"/);
    expect(text(html)).toBe(
      [
        "Standard metrics",
        "Shown under your Metrics library when you choose a metric on a Request. Only you see these choices.",
        "Task completion rate How many people who start a task finish it.",
        "Time on task How long a task takes, start to finish.",
        "Error rate How many attempts at a task hit an error.",
        "Conversion rate How many people who reach one step go on to the next.",
        "Feature adoption rate How many active people use a feature.",
        "CSAT How many people answer 4 or 5 to “How satisfied are you?”",
        "Retention rate How many new people come back after a set number of days.",
      ].join(" "),
    );
  });

  it("are all on to start, each named after its Standard metric", () => {
    expect(switches(render())).toEqual(
      [
        "Task completion rate",
        "Time on task",
        "Error rate",
        "Conversion rate",
        "Feature adoption rate",
        "CSAT",
        "Retention rate",
      ].map((name) => ({ name, on: true })),
    );
  });

  it("show the ones this person switched off as off", () => {
    expect(
      switches(render(["csat", "time_on_task"]))
        .filter((row) => !row.on)
        .map((row) => row.name),
    ).toEqual(["Time on task", "CSAT"]);
  });
});
