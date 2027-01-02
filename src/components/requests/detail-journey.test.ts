import { describe, expect, it } from "vitest";
import type { ReleaseState } from "@/lib/request-release";
import { detailJourney, stateLineText } from "./detail-properties";

// #127 story 13: the page's panel shows no due tag. Its countdown is the meta line's words under the title (#719,
// request-brief-first-render.test.ts); the peek's panel and the list keep the tag until #720.
const now = new Date("2026-10-28T12:00:00Z");
const releaseState: ReleaseState = {
  version: 1,
  ownerId: "ana",
  history: [],
  release: {
    exposureDate: "2026-10-01",
    audience: "All shoppers",
    evidence: "Rollout log",
    dueDate: "2026-10-25",
    startDate: "2026-10-01",
    windowKind: "relative",
  },
};
const measuring = { status: "done" as const, releaseState };

describe("The Request detail's status and due tag", () => {
  it("shows the due tag in the peek", () => {
    const { journey, due } = detailJourney(measuring, now, { peek: true });
    expect(journey.label).toBe("Measuring");
    expect(due).toMatchObject({ kind: "overdue", label: "Overdue 3 days" });
    expect(stateLineText(journey, null, due)).toBe("Measuring, Overdue 3 days");
  });

  it("leaves the due tag off the full Request page, where the meta line counts down", () => {
    const { journey, due } = detailJourney(measuring, now, { peek: false });
    expect(journey.label).toBe("Measuring");
    expect(due).toEqual({ kind: "none" });
    expect(stateLineText(journey, null, due)).toBe("Measuring");
  });
});
