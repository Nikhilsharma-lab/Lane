import { createElement, createRef, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { TriageResult } from "@/lib/ai/triage";
import { emptyRequest } from "./intake-form-model";
import { IntakeFormReview } from "./intake-form-review";

// 2026-12-12 (journey-create-to-pickup §4.2, Nikhil): when the gate reframes a Request, the review tells the requester
// to start with the problem next time. New Request and Edit Request's re-check share this review.

const SOLUTION_TITLE = "This is a solution, not a problem";
const SOLUTION_BODY =
  "Describe the problem first: who is affected and what goes wrong. Lane rewrote yours as a problem below. Check it, then create the Request.";
const HYBRID_TITLE = "Next time, start with the problem";
const HYBRID_BODY = "Lane put the problem first and kept your suggested change. Check both, then create the Request.";

const triages: Record<TriageResult["classification"], TriageResult> = {
  problem: { classification: "problem", reframedProblem: null, extractedSolution: null },
  solution: {
    classification: "solution",
    reframedProblem: "Buyers can’t tell which button pays.",
    extractedSolution: null,
  },
  hybrid: {
    classification: "hybrid",
    reframedProblem: "Buyers can’t tell which button pays.",
    extractedSolution: "Make the pay button larger.",
  },
};

const noop = () => {};
function render(
  classification: TriageResult["classification"],
  props: Partial<ComponentProps<typeof IntakeFormReview>> = {},
) {
  return renderToStaticMarkup(
    createElement(IntakeFormReview, {
      creating: false,
      headingRef: createRef<HTMLHeadingElement>(),
      triage: triages[classification],
      guided: false,
      restoredDraft: false,
      source: { ...emptyRequest, title: "Make the button bigger", description: "Make the pay button bigger." },
      offerReviewers: false,
      reviewers: [],
      projects: { projects: [] } as unknown as ComponentProps<typeof IntakeFormReview>["projects"],
      savedFramingChanges: [],
      problemRef: createRef<HTMLTextAreaElement>(),
      editedProblem: triages[classification].reframedProblem ?? "",
      setEditedProblem: noop,
      problemError: null,
      setProblemError: noop,
      attachments: [],
      failure: null,
      reviewFailureRef: createRef<HTMLDivElement>(),
      editing: undefined,
      preserveDraftForSignIn: noop,
      ...props,
    }),
  );
}
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
/** The notice under the heading: Arc's Alert, a note the heading's focus reads rather than a live region. */
const notice = (html: string) => html.match(/<div[^>]*id="intake-review-coaching"[^>]*>/)?.[0] ?? null;

describe("the review coaches the requester to start with the problem (2026-12-12)", () => {
  it("for a solution, warns that it is a solution and asks for the problem first", () => {
    const html = render("solution");
    const box = notice(html);
    expect(box).toMatch(/class="[^"]*warning/);
    expect(box).toContain('role="note"');
    expect(text(html)).toContain(SOLUTION_TITLE);
    expect(text(html)).toContain(SOLUTION_BODY);
    expect(text(html)).not.toContain(HYBRID_TITLE);
  });

  it("for a hybrid, says next time start with the problem, in the info tone", () => {
    const html = render("hybrid");
    const box = notice(html);
    expect(box).toMatch(/class="[^"]*info/);
    expect(box).toContain('role="note"');
    expect(text(html)).toContain(HYBRID_TITLE);
    expect(text(html)).toContain(HYBRID_BODY);
    expect(text(html)).not.toContain(SOLUTION_TITLE);
  });

  it("for a problem, shows no notice", () => {
    const html = render("problem");
    expect(notice(html)).toBeNull();
    expect(text(html)).not.toContain(SOLUTION_TITLE);
    expect(text(html)).not.toContain(HYBRID_TITLE);
    expect(html).not.toContain("aria-describedby");
  });

  it.each(["solution", "hybrid"] as const)(
    "for a %s, the notice sits under the focused heading, which it describes, and the old AI line is gone",
    (classification) => {
      const html = render(classification);
      expect(html).toMatch(
        /<h2[^>]*data-composer-autofocus=""[^>]*aria-describedby="intake-review-coaching"|<h2[^>]*aria-describedby="intake-review-coaching"[^>]*data-composer-autofocus=""/,
      );
      expect(html.indexOf("Review Request")).toBeLessThan(html.indexOf('id="intake-review-coaching"'));
      expect(html.indexOf('id="intake-review-coaching"')).toBeLessThan(html.indexOf("Problem to solve"));
      expect(html).not.toContain("suggested a problem");
      // Everything else on the review stays.
      expect(text(html)).toContain("Problem to solve");
      expect(text(html)).toContain("Your original description will also be saved.");
      expect(text(html)).toContain("Your original Request");
      if (classification === "hybrid") expect(text(html)).toContain("Suggested change");
    },
  );

  it("on the first run, the hint says what Lane's AI read without repeating the notice's instruction", () => {
    const html = render("solution", { guided: true });
    expect(text(html)).toContain("Lane’s AI read this as a fix.");
    expect(text(html)).not.toContain("framing check");
    expect(text(html)).not.toContain("If the problem is wrong, change it");
  });

  it("when editing, ends by asking to save the changes, as an edit creates nothing", () => {
    const editing = { request: {}, onSaved: noop } as unknown as ComponentProps<typeof IntakeFormReview>["editing"];
    const solution = text(render("solution", { editing }));
    expect(solution).toContain(
      "Describe the problem first: who is affected and what goes wrong. Lane rewrote yours as a problem below. Check it, then save your changes.",
    );
    expect(solution).not.toContain("create the Request");
    expect(text(render("hybrid", { editing }))).toContain(
      "Lane put the problem first and kept your suggested change. Check both, then save your changes.",
    );
  });
});
