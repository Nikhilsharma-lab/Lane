import { describe, expect, it } from "vitest";
import { EMPTY_METRIC_IMPACT } from "./request-impact";
import { createEmptyMeasurementPlan } from "./request-measurement";
import { intakeDraftStorageKey, readIntakeDraft, writeIntakeDraft } from "./intake-draft";
import { DEFINITION_ID, NOW, SCOPE, memoryStorage, source } from "./intake-draft-fixtures";

describe("Intake draft recovery", () => {
  it("round-trips an incomplete form without requiring valid submission data", () => {
    const storage = memoryStorage();

    writeIntakeDraft(
      storage,
      SCOPE,
      {
        source: source("No", "Still shaping this"),
        review: null,
      },
      NOW,
    );

    expect(readIntakeDraft(storage, SCOPE, NOW)).toEqual({
      version: 2,
      savedAt: NOW,
      source: {
        ...source("No", "Still shaping this"),
        prdUrl: "",
        prdFile: false,
        prdFromParent: false,
        projectId: null,
        requestType: null,
        priority: "none",
        expectedImpact: null,
      },
      previousProblem: "",
      review: null,
    });
  });

  it("restores the Metric definitions picked for the main metric and guardrails (#198)", () => {
    const storage = memoryStorage();
    const expectedImpact = {
      ...createEmptyMeasurementPlan(),
      primary: {
        ...createEmptyMeasurementPlan().primary,
        key: "definition" as const,
        definitionId: DEFINITION_ID,
        name: "Signups",
        unit: "count" as const,
        current: 40,
      },
      guardrails: [
        {
          key: "definition" as const,
          definitionId: DEFINITION_ID,
          name: "Signups",
          unit: "count" as const,
          current: null,
          noBaseline: false as const,
          operator: "at_least" as const,
          limit: null,
        },
      ],
    };
    writeIntakeDraft(storage, SCOPE, { source: { ...source("Signup drop", ""), expectedImpact }, review: null }, NOW);
    expect(readIntakeDraft(storage, SCOPE, NOW)?.source.expectedImpact).toEqual(expectedImpact);
  });

  it("restores an incomplete impact-only draft without dropping it", () => {
    const storage = memoryStorage();
    const expectedImpact = {
      kind: "metric" as const,
      metric: "Conversion",
      baseline: null,
      target: null,
      unit: "%",
      source: "",
      reviewAfterDays: null,
    };
    writeIntakeDraft(storage, SCOPE, { source: { ...source("", ""), expectedImpact }, review: null }, NOW);
    expect(readIntakeDraft(storage, SCOPE, NOW)?.source.expectedImpact).toEqual(expectedImpact);
  });

  it("does not restore an untouched blank impact section as a draft", () => {
    const storage = memoryStorage();
    writeIntakeDraft(
      storage,
      SCOPE,
      { source: { ...source("", ""), expectedImpact: EMPTY_METRIC_IMPACT }, review: null },
      NOW,
    );
    expect(storage.getItem(intakeDraftStorageKey(SCOPE))).toBeNull();
  });

  it.each([
    ["audienceName", "Paid customers"],
    ["platformName", "Desktop app"],
  ] as const)("retains an inactive custom %s in an otherwise blank draft", (field, name) => {
    const storage = memoryStorage();
    const expectedImpact = createEmptyMeasurementPlan();
    expectedImpact.measurement[field] = name;

    writeIntakeDraft(storage, SCOPE, { source: { ...source("", ""), expectedImpact }, review: null }, NOW);

    expect(readIntakeDraft(storage, SCOPE, NOW)?.source.expectedImpact).toMatchObject({
      kind: "measurement",
      measurement: { audience: "all", platform: "all", [field]: name },
    });
  });

  it("does not retain an otherwise blank draft for whitespace-only custom scope names", () => {
    const storage = memoryStorage();
    const expectedImpact = createEmptyMeasurementPlan();
    expectedImpact.measurement.audienceName = "  ";
    expectedImpact.measurement.platformName = "\t ";

    writeIntakeDraft(storage, SCOPE, { source: { ...source("", ""), expectedImpact }, review: null }, NOW);

    expect(storage.getItem(intakeDraftStorageKey(SCOPE))).toBeNull();
  });

  it("ignores default units but keeps a deliberately changed unit-only draft", () => {
    const storage = memoryStorage();
    if (EMPTY_METRIC_IMPACT.kind !== "metric") throw new Error("Expected the default metric impact");
    writeIntakeDraft(
      storage,
      SCOPE,
      { source: { ...source("", ""), expectedImpact: { ...EMPTY_METRIC_IMPACT, unit: "%" } }, review: null },
      NOW,
    );
    expect(storage.getItem(intakeDraftStorageKey(SCOPE))).toBeNull();
    for (const unit of ["ms", ""]) {
      const expectedImpact = { ...EMPTY_METRIC_IMPACT, unit };
      writeIntakeDraft(storage, SCOPE, { source: { ...source("", ""), expectedImpact }, review: null }, NOW);
      expect(readIntakeDraft(storage, SCOPE, NOW)?.source.expectedImpact).toEqual(expectedImpact);
    }
  });

  it.each([
    { metric: "Error rate", operator: "at_most" as const, limit: null, unit: "%" },
    { metric: "", operator: "at_most" as const, limit: 0, unit: "%" },
    { metric: "", operator: "at_most" as const, limit: null, unit: "ms" },
    { metric: "", operator: "at_least" as const, limit: null, unit: "%" },
  ])("keeps a guardrail-only partial draft %#", (guardrail) => {
    const storage = memoryStorage();
    const expectedImpact = { ...EMPTY_METRIC_IMPACT, guardrail };
    writeIntakeDraft(storage, SCOPE, { source: { ...source("", ""), expectedImpact }, review: null }, NOW);
    expect(readIntakeDraft(storage, SCOPE, NOW)?.source.expectedImpact).toEqual(expectedImpact);
  });

  it("preserves an explicitly added guardrail before its fields are completed", () => {
    const storage = memoryStorage();
    const guardrail = { metric: "", operator: "at_most" as const, limit: null, unit: "%" };
    const expectedImpact = { ...EMPTY_METRIC_IMPACT, guardrail };
    writeIntakeDraft(storage, SCOPE, { source: { ...source("", ""), expectedImpact }, review: null }, NOW);
    expect(readIntakeDraft(storage, SCOPE, NOW)?.source.expectedImpact).toEqual(expectedImpact);
  });

  it("keeps an open guardrail pane even before it has field values", () => {
    const storage = memoryStorage();
    const expectedImpact = { ...EMPTY_METRIC_IMPACT, guardrailEdit: { previous: null } };
    writeIntakeDraft(storage, SCOPE, { source: { ...source("", ""), expectedImpact }, review: null }, NOW);
    expect(readIntakeDraft(storage, SCOPE, NOW)?.source.expectedImpact).toEqual(expectedImpact);
  });

  it.each(["metric", "verification"] as const)(
    "restores uncommitted guardrail edits and their cancel snapshot on %s",
    (kind) => {
      const storage = memoryStorage();
      const previous = {
        metric: "Weekly support requests",
        operator: "at_most" as const,
        limit: 20,
        unit: "requests per week",
      };
      const pending = { metric: "Weekly support requests", operator: "at_least" as const, limit: null, unit: "" };
      const impact =
        kind === "metric"
          ? EMPTY_METRIC_IMPACT
          : { kind: "verification" as const, result: "", source: "", reviewAfterDays: null };
      const expectedImpact = { ...impact, guardrail: pending, guardrailEdit: { previous } };
      writeIntakeDraft(storage, SCOPE, { source: { ...source("", ""), expectedImpact }, review: null }, NOW);
      expect(readIntakeDraft(storage, SCOPE, NOW)?.source.expectedImpact).toEqual(expectedImpact);
    },
  );

  it("does not restore pending state after a guardrail is committed or canceled", () => {
    const storage = memoryStorage();
    const guardrail = {
      metric: "Weekly support requests",
      operator: "at_most" as const,
      limit: 20,
      unit: "requests per week",
    };
    writeIntakeDraft(
      storage,
      SCOPE,
      {
        source: { ...source("", ""), expectedImpact: { ...EMPTY_METRIC_IMPACT, guardrail, guardrailEdit: undefined } },
        review: null,
      },
      NOW,
    );
    expect(readIntakeDraft(storage, SCOPE, NOW)?.source.expectedImpact).toEqual({ ...EMPTY_METRIC_IMPACT, guardrail });
    writeIntakeDraft(
      storage,
      SCOPE,
      {
        source: {
          ...source("", ""),
          expectedImpact: { ...EMPTY_METRIC_IMPACT, guardrail: undefined, guardrailEdit: undefined },
        },
        review: null,
      },
      NOW,
    );
    expect(readIntakeDraft(storage, SCOPE, NOW)).toBeNull();
  });
});
