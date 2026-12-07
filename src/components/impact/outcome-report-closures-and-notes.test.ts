import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { QuarterNote } from "@/lib/impact-read-model";
import type { ClosureCorrection } from "@/lib/request-outcome";
import {
  ADOPTION,
  AUGUST,
  ORG,
  Q3,
  ROWS,
  closure,
  correction,
  exception,
  html,
  plan,
  row,
  section,
  text,
} from "./outcome-report-fixtures";

// Dates read "24 Oct" in the current year and "24 Oct 2025" in others (#261): pin the year these fixtures are in.
beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-23T12:00:00.000Z") });
});
afterAll(() => {
  vi.useRealTimers();
});

describe("Outcome report: Same problem iterations (#218)", () => {
  const grouped = ROWS.map((entry) =>
    ["a", "d"].includes(entry.id) ? { ...entry, sameProblemGroup: "group-checkout" } : entry,
  );

  it("notes a Request's iteration, linking to its group on the Request page", () => {
    const markup = html(Q3, grouped);
    // a was filed first, d second: d is the 2nd iteration, closed without a result.
    expect(markup).toContain('href="/requests/a#iterations"');
    expect(section(markup, "Checkout", 3)).toContain("1st iteration of this problem");
    expect(section(markup, "Closed without a result")).toContain("2nd iteration of this problem");
    expect(markup).toContain('href="/requests/d#iterations"');
  });

  it("adds no note to a Request in no group", () => {
    expect(text(html(Q3))).not.toContain("iteration");
  });
});

describe("Outcome report: closed without a result", () => {
  it("groups Released work closed without a result by reason, with each reason given", () => {
    const closed = section(html(Q3), "Closed without a result");
    expect(closed).toMatch(
      /Rolled back 1 LAN-4 Request 4 .*Broke checkout on Safari.* Can’t be measured 1 LAN-5 Request 5 .*No event data/,
    );
    expect(closed).toContain("Not in any total");
  });

  it("lists work closed before any Release by the day it was closed", () => {
    const dropped = row({
      id: "g",
      requestNumber: 7,
      status: "in_progress",
      releaseState: null,
      exceptionClosure: { ...exception("other", "Superseded"), release: null },
    });
    const closed = section(html(Q3, [...ROWS, dropped]), "Closed without a result");
    expect(closed).toMatch(/LAN-7 Request 7 .*Closed before any release 10 Sep/);
    expect(section(html(Q3, [...ROWS, dropped]), "At a glance")).toContain(
      "Shipped 5 Measured 2 Still due 1 Closed without a result 3",
    );
  });
});

describe("Outcome report: empty and long content", () => {
  it("shows a clear empty state when nothing was Released in the period", () => {
    const body = text(html({ kind: "quarter", year: 2026, quarter: 1 }));
    expect(body).toContain("Nothing was Released in Q1 2026.");
    expect(body).not.toContain("At a glance");
    expect(body).toContain("Up to date as of 23 Oct");
  });

  it("keeps a long title and problem as text that wraps, never cut short", () => {
    const long = "A".repeat(400);
    const markup = html(Q3, [
      row({ id: "x", requestNumber: 9, title: long, problem: `${long}B`, outcomeClosure: closure(plan(), 46, "x") }),
    ]);
    expect(text(section(markup, "No Project", 3))).toContain(`LAN-9 ${long}`);
    expect(text(markup)).toContain(`${long}B`);
  });
});

describe("Outcome report: What we learned (#209)", () => {
  const learnedFix: ClosureCorrection = {
    ...correction,
    operationId: "op-l",
    field: "learned",
    correction: "Fewer fields beat a shorter page",
    revision: 3,
  };
  const rows = [
    row({
      id: "a",
      requestNumber: 1,
      projectId: "p1",
      projectName: "Checkout",
      outcomeClosure: closure(plan(), 46, "e1", { learned: "Shoppers trust a shorter form" }),
    }),
    row({
      id: "b",
      requestNumber: 2,
      outcomeClosure: closure(ADOPTION, 130, "e2", { learned: "First wording" }),
      expectedImpact: ADOPTION,
      closureCorrections: [learnedFix],
    }),
    row({
      id: "d",
      requestNumber: 4,
      exceptionClosure: {
        ...exception("rolled_back", "Broke checkout on Safari"),
        learned: "Test on Safari before release",
      },
    }),
  ];

  it("shows each Request's What we learned line", () => {
    expect(section(html(Q3, rows), "Checkout", 3)).toContain("What we learned Shoppers trust a shorter form");
  });

  it("shows a corrected line marked Corrected, in place of the original", () => {
    const other = section(html(Q3, rows), "No Project", 3);
    expect(other).toContain("What we learned Fewer fields beat a shorter page Corrected");
    expect(other).not.toContain("First wording");
  });

  it("shows What we learned on work closed without a result", () => {
    expect(section(html(Q3, rows), "Closed without a result")).toContain(
      "What we learned Test on Safari before release",
    );
  });
});

describe("Outcome report: Quarter notes (#209)", () => {
  const notes: QuarterNote[] = [
    {
      year: 2026,
      quarter: 3,
      text: "We rebuilt checkout.\nNotes: https://example.test/q3.",
      editorName: "Ada Admin",
      editedAt: "2026-09-30T10:00:00.000Z",
    },
    { year: 2026, quarter: 1, text: "Winter", editorName: "Bo Admin", editedAt: "2026-03-01T10:00:00.000Z" },
  ];

  it("ends a quarter's report with its note, links in it, and who last edited it and when", () => {
    const markup = html(Q3, ROWS, { quarterNotes: notes });
    const note = section(markup, "Quarter note, Q3 2026");
    expect(note).toContain("We rebuilt checkout. Notes: https://example.test/q3");
    expect(note).toContain("Last edited by Ada Admin on 30 Sep");
    expect(markup).toContain('href="https://example.test/q3"');
    const headings = [...markup.matchAll(/<h2[^>]*>(.*?)<\/h2>/g)].map((match) => text(match[1]).trim());
    expect(headings.at(-1)).toBe("Quarter note, Q3 2026");
  });

  it("never turns anything but a web address into a link", () => {
    const markup = html(Q3, ROWS, {
      quarterNotes: [{ ...notes[0], text: "javascript:alert(1) <b>bold</b> mailto:a@example.test" }],
    });
    expect(markup).not.toContain('href="javascript');
    expect(markup).not.toContain('href="mailto');
    expect(markup).not.toContain("<b>");
  });

  it("says when a quarter has no note yet, and still shows the note when nothing was Released", () => {
    expect(section(html({ kind: "quarter", year: 2026, quarter: 2 }), "Quarter note, Q2 2026")).toContain(
      "No Quarter note for Q2 2026.",
    );
    const empty = text(html({ kind: "quarter", year: 2026, quarter: 1 }, ROWS, { quarterNotes: notes }));
    expect(empty).toContain("Nothing was Released in Q1 2026.");
    expect(empty).toContain("Winter");
  });

  it("shows all four of a year's notes, and none on a month", () => {
    const year = html({ kind: "year", year: 2026 }, ROWS, { quarterNotes: notes });
    const quarters = section(year, "Quarter notes");
    expect(quarters).toMatch(
      /Q1 2026 Winter .* Q2 2026 No Quarter note for Q2 2026\. Q3 2026 We rebuilt checkout.* Q4 2026 No Quarter note for Q4 2026\./,
    );
    expect(text(html(AUGUST, ROWS, { quarterNotes: notes }))).not.toContain("Quarter note");
  });

  it("gives only an Admin the controls to write or edit a note", () => {
    expect(html(Q3, ROWS, { quarterNotes: notes })).not.toMatch(/Edit the Q3 2026 note|Write the/);
    expect(text(html(Q3, ROWS, { quarterNotes: notes, quarterNoteEditor: { orgId: ORG } }))).toContain(
      "Edit the Q3 2026 note",
    );
    expect(
      text(html({ kind: "quarter", year: 2026, quarter: 2 }, ROWS, { quarterNoteEditor: { orgId: ORG } })),
    ).toContain("Write the Q2 2026 note");
  });

  it("offers no control for a quarter that hasn't begun", () => {
    expect(text(html({ kind: "year", year: 2026 }, ROWS, { quarterNoteEditor: { orgId: ORG } }))).toContain(
      "Write the Q4 2026 note",
    );
    expect(
      text(html({ kind: "quarter", year: 2027, quarter: 1 }, ROWS, { quarterNoteEditor: { orgId: ORG } })),
    ).not.toContain("Write the");
  });
});

describe("Outcome report: printing (#209)", () => {
  it("offers print or save as PDF, and the printed page names the report, its period and as-of date", () => {
    const markup = html(Q3);
    expect(markup).toMatch(/<button[^>]*>.*Print or save as PDF.*<\/button>/);
    const printed = text(markup);
    expect(printed).toContain("Outcome report");
    expect(printed).toContain("Q3 2026 · Up to date as of 23 Oct");
  });
});
