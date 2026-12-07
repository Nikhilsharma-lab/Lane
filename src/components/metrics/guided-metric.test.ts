import { describe, expect, it } from "vitest";
import {
  blankGuide,
  buildMetricDefinition,
  chooseKind,
  defaultChoices,
  defaultsLine,
  guideKinds,
  kindsForUnit,
} from "./guided-metric";

const answered = (values: Partial<typeof blankGuide>) => buildMetricDefinition({ ...blankGuide, ...values });
const lineOf = (values: Partial<typeof blankGuide>) => {
  const result = answered(values);
  if (!result.ok) throw new Error(JSON.stringify(result.fields));
  return result.values.howCounted;
};

describe("guided definitions", () => {
  it("does not invent missing measurement details", () => {
    expect(buildMetricDefinition(blankGuide).ok).toBe(false);
  });

  it("rejects identical start and finish", () => {
    expect(
      answered({
        kind: "completion",
        name: "Signup",
        start: "Start",
        end: " start ",
        basis: "people",
        window: "24 hours",
      }).ok,
    ).toBe(false);
  });
});

// #528 (#495): the counting lines read plainly, with no "× 100" arithmetic.
describe("counting lines", () => {
  it("says who finishes within the window, and that each counts once", () => {
    expect(
      answered({
        kind: "completion",
        name: "Signup completion",
        start: "Signup started",
        end: "Account created",
        basis: "people",
        window: "24 hours",
      }),
    ).toEqual({
      ok: true,
      values: {
        name: "Signup completion",
        unit: "percent",
        link: "",
        howCounted:
          "Percentage of people who go from “Signup started” to “Account created” within 24 hours. Each person counts once.",
      },
    });
    expect(
      lineOf({
        kind: "completion",
        name: "Checkout",
        start: "Checkout opened",
        end: "Paid",
        basis: "visits",
        window: "7 days",
      }),
    ).toBe("Percentage of visits who go from “Checkout opened” to “Paid” within 7 days. Each visit counts once.");
  });

  it("says what share of the whole group the counted ones are", () => {
    expect(
      lineOf({
        kind: "share",
        name: "Checkout error rate",
        whole: "Checkout attempts",
        part: "Attempts with a payment error",
        basis: "attempts",
      }),
    ).toBe("Percentage of “Checkout attempts” that are “Attempts with a payment error”. Each attempt counts once.");
  });

  it("counts every time, or each person once", () => {
    expect(lineOf({ kind: "count", name: "Orders", event: "An order is placed", basis: "occurrences" })).toBe(
      "Number of times “An order is placed” happens, repeats included.",
    );
    expect(lineOf({ kind: "count", name: "Buyers", event: "An order is placed", basis: "people" })).toBe(
      "Number of people for whom “An order is placed” happens. Each person counts once.",
    );
  });

  it("gives the median or average time in its unit, leaving out unfinished attempts", () => {
    expect(
      answered({
        kind: "time",
        name: "Checkout time",
        start: "Checkout opened",
        end: "Order confirmed",
        summary: "Median",
        unit: "minutes",
      }),
    ).toMatchObject({
      ok: true,
      values: {
        unit: "minutes",
        howCounted:
          "Median time from “Checkout opened” to “Order confirmed”, in minutes. Unfinished attempts don’t count.",
      },
    });
    expect(
      lineOf({ kind: "time", name: "Setup", start: "Setup opened", end: "Done", summary: "Average", unit: "seconds" }),
    ).toBe("Average time from “Setup opened” to “Done”, in seconds. Unfinished attempts don’t count.");
  });

  it("never writes arithmetic", () => {
    const lines = [
      lineOf({ kind: "completion", name: "A", start: "a", end: "b", basis: "attempts", window: "1 hour" }),
      lineOf({ kind: "share", name: "B", whole: "a", part: "b", basis: "people" }),
      lineOf({ kind: "count", name: "C", event: "a", basis: "occurrences" }),
      lineOf({ kind: "time", name: "D", start: "a", end: "b", summary: "Median", unit: "seconds" }),
    ];
    for (const line of lines) expect(line).not.toMatch(/×|\*|divide/i);
  });
});

// #528 (#495): one page. Four question cards, then only the answers that need words; the rest are defaults.
describe("the one-page Add", () => {
  const kinds = ["completion", "share", "count", "time"] as const;

  it("asks four questions, each with an everyday example in words and no arrow", () => {
    expect(guideKinds.map(({ label, description }) => [label, description])).toEqual([
      ["How many finish?", "60 of 100 people who open checkout go on to pay. That’s 60%."],
      ["What share of a group?", "10 of 100 checkout attempts show an error. That’s 10%."],
      ["How many times?", "60 orders are placed in a week."],
      ["How long?", "Checkout takes 2 minutes, from opening it to paying."],
    ]);
    expect(JSON.stringify(guideKinds)).not.toContain("→");
  });

  it("needs at most three answers once a question is chosen: the words, and the name", () => {
    const missing = (kind: string) => {
      const result = buildMetricDefinition(chooseKind(blankGuide, kind));
      return result.ok ? [] : Object.keys(result.fields).sort();
    };
    expect(missing("completion")).toEqual(["end", "name", "start"]);
    expect(missing("share")).toEqual(["name", "part", "whole"]);
    expect(missing("count")).toEqual(["event", "name"]);
    expect(missing("time")).toEqual(["end", "name", "start"]);
  });

  it("keeps the name and the start and finish when the question changes", () => {
    const answers = { ...blankGuide, name: "Checkout", start: "Opened", end: "Paid", event: "Paid" };
    expect(chooseKind(answers, "time")).toMatchObject({ kind: "time", name: "Checkout", start: "Opened", end: "Paid" });
    expect(chooseKind(answers, "count")).toMatchObject({ event: "" });
  });

  it("says the defaults in one line", () => {
    const line = (kind: string) => defaultsLine(chooseKind(blankGuide, kind));
    expect(kinds.map(line)).toEqual([
      "Counting each person once, if they finish within 7 days.",
      "Counting each attempt once.",
      "Counting every time it happens.",
      "Using the median time, in minutes.",
    ]);
  });

  it("lets each default change, behind Change", () => {
    const choices = (kind: string) =>
      defaultChoices(kind).map(({ label, options }) => [label, options.map((option) => option.label)]);
    expect(choices("completion")).toEqual([
      ["Count", ["People", "Attempts", "Visits"]],
      ["Finish within", ["1 hour", "24 hours", "7 days", "30 days"]],
    ]);
    expect(choices("share")).toEqual([["Count", ["People", "Attempts", "Visits"]]]);
    expect(choices("count")).toEqual([["Count", ["Every time", "Once per person"]]]);
    expect(choices("time")).toEqual([
      ["Typical time", ["Median (the middle one)", "Average"]],
      ["In", ["Seconds", "Minutes"]],
    ]);
  });

  it("writes each changed default into the line and the counting line", () => {
    const words = { name: "Checkout", start: "Opened", end: "Paid", whole: "Attempts", part: "Failed", event: "Paid" };
    for (const kind of kinds)
      for (const { key, options } of defaultChoices(kind)) {
        const lines = options.map((option) => {
          const values = { ...chooseKind(blankGuide, kind), ...words, [key]: option.value };
          return `${defaultsLine(values)} ${lineOf(values)}`;
        });
        expect(new Set(lines).size, `${kind} ${key}`).toBe(options.length);
      }
  });

  it("keeps a timed metric's unit, offering no other", () => {
    expect(chooseKind(blankGuide, "time", "seconds")).toMatchObject({ unit: "seconds" });
    expect(defaultChoices("time", "seconds")[1].options.map((option) => option.label)).toEqual(["Seconds"]);
  });
});

// #288: "Add how it's counted" asks only the questions that measure in the metric's unit already.
describe("questions for a unit", () => {
  it("offers the kinds that measure in the unit, or every kind for a new metric", () => {
    const kinds = (unit?: string) => kindsForUnit(unit).map((kind) => kind.value);
    expect(kinds("percent")).toEqual(["completion", "share"]);
    expect(kinds("count")).toEqual(["count"]);
    expect(kinds("seconds")).toEqual(["time"]);
    expect(kinds("minutes")).toEqual(["time"]);
    expect(kinds()).toEqual(["completion", "share", "count", "time"]);
  });
});
