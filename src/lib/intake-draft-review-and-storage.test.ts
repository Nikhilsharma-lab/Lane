import { describe, expect, it, vi } from "vitest";
import { createTriageToken, verifyTriageToken } from "./triage-token";
import { CONTEXT_MAX, DESCRIPTION_MAX, TITLE_MAX, USEFUL_LINK_MAX, requestSchema } from "./request-schema";
import { MAX_MEASUREMENT_GUARDRAILS, MEASUREMENT_SCOPE_NAME_MAX } from "./request-measurement";

import {
  clearIntakeDraft,
  hasIntakeDraft,
  intakeDraftScope,
  intakeDraftStorageKey,
  readIntakeDraft,
  writeIntakeDraft,
} from "./intake-draft";
import { DEFINITION_ID, NOW, SCOPE, memoryStorage, source } from "./intake-draft-fixtures";

describe("Intake draft recovery", () => {
  it("preserves a previous review's edited problem while impact is completed", () => {
    const storage = memoryStorage();
    const previousProblem = "People cannot recover their saved changes after returning.";
    const draft = {
      source: source("Draft recovery", "People lose work when returning to a Request."),
      review: null,
      previousProblem,
    };
    writeIntakeDraft(storage, SCOPE, draft, NOW);
    expect(readIntakeDraft(storage, SCOPE, NOW)).toMatchObject(draft);
  });

  it("keeps the reviewed text origin when the current description has changed", () => {
    const storage = memoryStorage();
    const previousProblemSource = { title: "Saved drafts", description: "Add a tab for saved drafts." };
    const draft = {
      source: source("Payment confirmation", "Add a confirmation after card payment."),
      review: null,
      previousProblem: "Returning customers cannot find their unfinished drafts.",
      previousProblemSource,
    };
    writeIntakeDraft(storage, SCOPE, draft, NOW);
    expect(readIntakeDraft(storage, SCOPE, NOW)).toMatchObject({
      previousProblem: "Returning customers cannot find their unfinished drafts.",
      previousProblemSource,
    });
  });

  it("keeps a property-only draft and restores its selections", () => {
    const storage = memoryStorage();
    const properties = { projectId: "00000000-0000-4000-a000-000000000001", requestType: "new_feature" as const };
    writeIntakeDraft(storage, SCOPE, { source: { ...source("", ""), ...properties }, review: null }, NOW);
    expect(readIntakeDraft(storage, SCOPE, NOW)?.source).toMatchObject(properties);
  });

  it("keeps the PRD link, even as the only change (#532)", () => {
    const storage = memoryStorage();
    const prd = { prdUrl: "https://docs.example.test/prd" };
    writeIntakeDraft(storage, SCOPE, { source: { ...source("", ""), ...prd }, review: null }, NOW);
    expect(readIntakeDraft(storage, SCOPE, NOW)?.source).toMatchObject(prd);
  });

  it("keeps whether the PRD is a file, so an Edit keeps or removes its saved file as left (#533)", () => {
    const storage = memoryStorage();
    writeIntakeDraft(
      storage,
      SCOPE,
      { source: { ...source("Invoices", "Find them"), prdFile: true }, review: null },
      NOW,
    );
    expect(readIntakeDraft(storage, SCOPE, NOW)?.source).toMatchObject({ prdFile: true, prdUrl: "" });
  });

  it("keeps reviewer picks and their question like the other properties, even as the only change", () => {
    const storage = memoryStorage();
    const reviewers = {
      people: [
        {
          nominee: { kind: "member" as const, userId: "user_sam" },
          name: "Sam Lee",
          email: "sam@example.test",
          role: "member",
        },
        {
          nominee: { kind: "member" as const, userId: "user_ana" },
          name: "Ana Diaz",
          email: "ana@example.test",
          role: "admin",
        },
      ],
      question: "Can we build this with the current API?",
    };
    writeIntakeDraft(storage, SCOPE, { source: source("", ""), review: null, reviewers }, NOW);
    expect(readIntakeDraft(storage, SCOPE, NOW)?.reviewers).toEqual(reviewers);
    // A question alone is work too.
    writeIntakeDraft(
      storage,
      SCOPE,
      { source: source("", ""), review: null, reviewers: { people: [], question: "Ready?" } },
      NOW,
    );
    expect(readIntakeDraft(storage, SCOPE, NOW)?.reviewers).toEqual({ people: [], question: "Ready?" });
    // No picks and no question is not.
    writeIntakeDraft(
      storage,
      SCOPE,
      { source: source("", ""), review: null, reviewers: { people: [], question: " " } },
      NOW,
    );
    expect(readIntakeDraft(storage, SCOPE, NOW)).toBeNull();
  });

  it("drops unreadable reviewer picks but keeps the rest of the draft", () => {
    const storage = memoryStorage();
    storage.setItem(
      intakeDraftStorageKey(SCOPE),
      JSON.stringify({
        version: 2,
        savedAt: NOW,
        source: source("Kept", "Still here"),
        review: null,
        reviewers: { people: [{ nominee: { kind: "member" } }], question: "" },
      }),
    );
    const draft = readIntakeDraft(storage, SCOPE, NOW);
    expect(draft?.source).toMatchObject({ title: "Kept" });
    expect(draft?.reviewers).toBeUndefined();
    // #211: a draft saved while pending invitations could review drops those picks too.
    const invited = {
      nominee: { kind: "invitation", invitationId: "inv_1", email: "new@example.test" },
      name: "new@example.test",
      email: "new@example.test",
    };
    storage.setItem(
      intakeDraftStorageKey(SCOPE),
      JSON.stringify({
        version: 2,
        savedAt: NOW,
        source: source("Kept", "Still here"),
        review: null,
        reviewers: { people: [invited], question: "" },
      }),
    );
    expect(readIntakeDraft(storage, SCOPE, NOW)?.reviewers).toBeUndefined();
  });

  it("restores old drafts with unset properties", () => {
    const storage = memoryStorage();
    storage.setItem(
      intakeDraftStorageKey(SCOPE),
      JSON.stringify({ version: 2, savedAt: NOW, source: source("Old request", "Existing draft"), review: null }),
    );
    expect(readIntakeDraft(storage, SCOPE, NOW)).toMatchObject({
      source: { projectId: null, requestType: null, expectedImpact: null },
      previousProblem: "",
    });
    expect(readIntakeDraft(storage, SCOPE, NOW)?.reviewers).toBeUndefined();
  });

  it("restores a confirmed review with its signed token and edited framing", () => {
    const storage = memoryStorage();
    const review = {
      triage: {
        classification: "hybrid" as const,
        reframedProblem: "Customers cannot understand what changed after a Request is reframed.",
        extractedSolution: "Add a changelog beside every Request.",
      },
      token: "signed.review.token",
      editedProblem: "Customers lose confidence when changes to a Request are invisible.",
    };

    writeIntakeDraft(
      storage,
      SCOPE,
      {
        source: source("Show Request changes", "Customers need the original intent and later framing kept together."),
        review,
      },
      NOW,
    );

    expect(readIntakeDraft(storage, SCOPE, NOW)?.review).toEqual(review);
  });

  it.each(["a", "界", "\u0001"])("preserves a full-length signed review, including encoded text %j", (character) => {
    vi.stubEnv("TRIAGE_TOKEN_SECRET", "draft-token-test-secret".repeat(3));
    try {
      const storage = memoryStorage();
      const linkPrefix = "https://example.test/";
      const fullSource = requestSchema.parse({
        title: character.repeat(TITLE_MAX),
        description: character.repeat(DESCRIPTION_MAX),
        affectedPeople: character.repeat(CONTEXT_MAX),
        desiredChange: character.repeat(CONTEXT_MAX),
        observedEvidence: character.repeat(CONTEXT_MAX),
        uncertainty: character.repeat(CONTEXT_MAX),
        usefulLink: linkPrefix + "a".repeat(USEFUL_LINK_MAX - linkPrefix.length),
        prdUrl: linkPrefix + "b".repeat(USEFUL_LINK_MAX - linkPrefix.length),
        // The largest plan: definition name copies at their limit and every guardrail (v5, #198).
        expectedImpact: {
          kind: "measurement",
          version: 5,
          primary: {
            key: "definition",
            definitionId: DEFINITION_ID,
            name: character.repeat(120),
            unit: "count",
            current: 1,
            target: 2,
            noBaseline: false,
            check: "",
          },
          measurement: {
            audience: "custom",
            audienceName: character.repeat(MEASUREMENT_SCOPE_NAME_MAX),
            platform: "custom",
            platformName: character.repeat(MEASUREMENT_SCOPE_NAME_MAX),
            windowDays: 30,
            exactDates: false,
            startDate: "",
            endDate: "",
          },
          guardrails: Array.from({ length: MAX_MEASUREMENT_GUARDRAILS }, () => ({
            key: "definition",
            definitionId: DEFINITION_ID,
            name: character.repeat(120),
            unit: "count",
            current: 1,
            noBaseline: false,
            operator: "at_most",
            limit: 3,
          })),
        },
      });
      const triage = {
        classification: "hybrid" as const,
        reframedProblem: character.repeat(DESCRIPTION_MAX),
        extractedSolution: character.repeat(DESCRIPTION_MAX),
      };
      const context = { orgId: "org_draft_size", userId: "user_draft_size" };
      const token = createTriageToken(fullSource, triage, context);
      expect(verifyTriageToken(token, context).valid).toBe(true);
      expect(token.length).toBeGreaterThan(20_000);
      expect(token.length).toBeLessThanOrEqual(256_000);
      const review = { triage, token, editedProblem: character.repeat(DESCRIPTION_MAX) };
      expect(writeIntakeDraft(storage, SCOPE, { source: fullSource, review }, NOW)).toBe(true);
      expect(readIntakeDraft(storage, SCOPE, NOW)).toMatchObject({ source: fullSource, review });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("removes empty, expired, future-dated, and malformed drafts", () => {
    const storage = memoryStorage();
    const key = intakeDraftStorageKey(SCOPE);

    expect(
      writeIntakeDraft(
        storage,
        SCOPE,
        {
          source: source(" ", ""),
          review: null,
        },
        NOW,
      ),
    ).toBe(true);
    expect(storage.getItem(key)).toBeNull();

    writeIntakeDraft(
      storage,
      SCOPE,
      {
        source: source("Expired", "Old draft"),
        review: null,
      },
      NOW - 24 * 60 * 60 * 1000 - 1,
    );
    expect(readIntakeDraft(storage, SCOPE, NOW)).toBeNull();

    storage.setItem(
      key,
      JSON.stringify({
        version: 2,
        savedAt: NOW + 60_001,
        source: source("Future", "Invalid clock"),
        review: null,
      }),
    );
    expect(readIntakeDraft(storage, SCOPE, NOW)).toBeNull();

    storage.setItem(key, "{not-json");
    expect(readIntakeDraft(storage, SCOPE, NOW)).toBeNull();
  });

  it("tells the composer provider whether a current draft is there, without a schema", () => {
    const storage = memoryStorage();
    const key = intakeDraftStorageKey(SCOPE);
    expect(hasIntakeDraft(storage, SCOPE, NOW)).toBe(false);

    writeIntakeDraft(storage, SCOPE, { source: source("Draft", "Waiting on /intake"), review: null }, NOW);
    expect(hasIntakeDraft(storage, SCOPE, NOW)).toBe(true);
    expect(
      hasIntakeDraft(
        storage,
        intakeDraftScope("79b84ae8-19a2-48c4-8d83-338463616c28", "00c80f80-693d-49c1-a9dd-dff0cebd660b"),
        NOW,
      ),
    ).toBe(false);
    // The same age and clock limits as readIntakeDraft.
    expect(hasIntakeDraft(storage, SCOPE, NOW + 24 * 60 * 60 * 1000)).toBe(true);
    expect(hasIntakeDraft(storage, SCOPE, NOW + 24 * 60 * 60 * 1000 + 1)).toBe(false);
    expect(hasIntakeDraft(storage, SCOPE, NOW - 60_001)).toBe(false);

    storage.setItem(key, JSON.stringify({ version: 1, savedAt: NOW }));
    expect(hasIntakeDraft(storage, SCOPE, NOW)).toBe(false);
    storage.setItem(key, "{not-json");
    expect(hasIntakeDraft(storage, SCOPE, NOW)).toBe(false);
    expect(
      hasIntakeDraft(
        {
          getItem: () => {
            throw new DOMException("Blocked", "SecurityError");
          },
        },
        SCOPE,
        NOW,
      ),
    ).toBe(false);
  });

  it("keeps drafts isolated by person and workspace and clears explicitly", () => {
    const storage = memoryStorage();
    const otherScope = intakeDraftScope("79b84ae8-19a2-48c4-8d83-338463616c28", "00c80f80-693d-49c1-a9dd-dff0cebd660b");

    writeIntakeDraft(
      storage,
      SCOPE,
      {
        source: source("Private draft", "Only for this person"),
        review: null,
      },
      NOW,
    );

    expect(readIntakeDraft(storage, otherScope, NOW)).toBeNull();
    clearIntakeDraft(storage, SCOPE);
    expect(readIntakeDraft(storage, SCOPE, NOW)).toBeNull();
  });
});
