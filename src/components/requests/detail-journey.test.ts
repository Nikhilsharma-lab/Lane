import { describe, expect, it } from "vitest";
import type { ReleaseState } from "@/lib/request-release";
import { journeyFactsOf, journeyStatus } from "@/lib/request-journey";
import { stateLineText } from "./detail-properties";

// #127 story 13, spec #715: no due tag beside the stage. The meta line counts down in words (#719,
// request-brief-first-render.test.ts) and the side panel has no Status (#720, request-side-panel-first-render.test.ts),
// so the name of the meta line's controls says the stage and the priority only.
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
const measuring = journeyStatus(journeyFactsOf({ status: "done", releaseState }));

describe("The name of the meta line's Status and Priority", () => {
  it("says the stage and the priority, with no due words", () => {
    expect(measuring.label).toBe("Measuring");
    expect(stateLineText(measuring, null)).toBe("Measuring");
    expect(stateLineText(measuring, "high")).toBe("Measuring, High priority");
    expect(stateLineText(measuring, "none")).toBe("Measuring, No priority");
  });
});
