/**
 * #525 (spec #523): the Goal section's three cards. Each card's goal, saved through New Request, Edit Request and
 * "Set the goal", is stored in the existing format and reopens with its own card selected. Seam: the Intake and edit
 * actions on the real test database, with the session and the AI review faked.
 */
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "@/lib/session";
import { goalCardOf, type GoalCard } from "@/lib/goal-cards";
import { requestEditSnapshot, requestEditValues } from "@/lib/request-edit";
import { addMembers } from "@/test/member-fixtures";
import { requireTestDatabase } from "@/test/test-database";

const ORG = "org_goal_cards";
const [GUEST, MEMBER] = ["goal_cards_guest", "goal_cards_member"];
const ROLES: Record<string, NonNullable<Session["role"]>> = { [GUEST]: "guest", [MEMBER]: "member" };
const session = vi.hoisted((): Session => ({ userId: "goal_cards_member", orgId: "org_goal_cards", role: "member" }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/session", () => ({ readSession: async () => ({ ...session }) }));
vi.mock("@/lib/rate-limit", () => ({ checkAiRateLimit: async () => ({ allowed: true }) }));
vi.mock("@/lib/ai/triage", () => ({
  triageRequest: async () => ({
    ok: true,
    triage: { classification: "problem", reframedProblem: null, extractedSolution: null },
  }),
}));

const url = new URL(process.env.DATABASE_URL!);
requireTestDatabase(process.env.DATABASE_URL);
const sql = postgres(url.toString(), { max: 2, prepare: false, onnotice: () => {} });
let signups: string;

beforeAll(async () => {
  await sql`insert into organizations(id,name,slug) values (${ORG},'Goal cards','goal-cards')`;
  for (const id of Object.keys(ROLES))
    await sql`insert into profiles(id,full_name,email) values (${id},${"Name " + id},${id + "@example.test"})`;
  await addMembers(ORG, ROLES);
  signups = (
    await sql`insert into metric_definitions (org_id,name,unit,created_by) values (${ORG},'Signups','count',${MEMBER}) returning id`
  )[0].id;
});
beforeEach(() => {
  vi.stubEnv("TRIAGE_TOKEN_SECRET", "goal-cards-test-secret".repeat(3));
  as(MEMBER);
});
afterAll(async () => {
  await sql`delete from organizations where id = ${ORG}`;
  await sql`delete from profiles where id in ${sql(Object.keys(ROLES))}`;
  await sql.end();
  vi.unstubAllEnvs();
});

function as(userId: string) {
  session.userId = userId;
  session.role = ROLES[userId];
}

const measurement = {
  audience: "all" as const,
  platform: "web" as const,
  windowDays: 30 as const,
  exactDates: false,
  startDate: "",
  endDate: "",
};
const empty = { key: "" as const, definitionId: null, name: "", unit: "" as const, current: null };
const goals = {
  metric: () => ({
    kind: "measurement" as const,
    version: 5 as const,
    primary: {
      key: "definition" as const,
      definitionId: signups,
      name: "Signups",
      unit: "count" as const,
      current: 120,
      target: 150,
      noBaseline: false,
      check: "" as const,
    },
    measurement,
    guardrails: [],
  }),
  check: () => ({
    kind: "measurement" as const,
    version: 5 as const,
    primary: {
      ...empty,
      key: "check" as const,
      target: null,
      noBaseline: false,
      check: "custom" as const,
      checkDetails: { result: "Download an invoice", steps: "Open an order", pass: "A PDF opens" },
    },
    measurement,
    guardrails: [],
  }),
  none: () => ({ kind: "no_measurable_impact" as const, reason: "A copy change on the settings page" }),
} satisfies Record<GoalCard, () => unknown>;
const CARDS = Object.keys(goals) as GoalCard[];

const draft = {
  title: "Invoices are hard to find",
  description: "Customers can't find where to download their invoices.",
  affectedPeople: "",
  desiredChange: "",
  observedEvidence: "",
  uncertainty: "",
  usefulLink: "",
};

/** Files a Request the way Intake does: the review, then the save. */
async function file(expectedImpact: unknown) {
  const intake = await import("../../intake/actions");
  const reviewed = await intake.runTriage({ ...draft, expectedImpact } as never, { orgId: ORG });
  if (!reviewed.success) return { reviewed, id: null };
  const saved = await intake.saveRequest({ token: reviewed.token, editedProblemText: null }, { orgId: ORG });
  return { reviewed, id: (saved as { requestId?: string }).requestId ?? null };
}
/** Saves a new goal through Edit Request (and "Set the goal", which is the same form), from the stored values. */
async function saveGoal(id: string, expectedImpact: unknown) {
  const { saveRequestEdits } = await import("./edit-actions");
  const current = requestEditValues((await detail(id)).request as never);
  const { reframedProblem, extractedSolution, ...rest } = current;
  return saveRequestEdits(
    id,
    {
      snapshot: requestEditSnapshot((await detail(id)).request as never),
      changes: { ...rest, reframedProblem, extractedSolution, expectedImpact } as never,
    },
    { orgId: ORG },
  );
}
async function detail(id: string) {
  const { loadRequestDetail } = await import("@/lib/data/requests");
  const loaded = await loadRequestDetail({ userId: session.userId, orgId: ORG, role: ROLES[session.userId] }, id);
  if (!loaded) throw new Error("Request not found");
  return loaded;
}
const stored = async (id: string) =>
  (await sql`select expected_impact, no_measurable_impact_reason from requests where id=${id}`)[0];
/** What the edit form opens on: the goal and the card it selects. */
const reopened = async (id: string) => {
  const { expectedImpact } = requestEditValues((await detail(id)).request as never);
  return { card: goalCardOf(expectedImpact), expectedImpact };
};
/** The goal as stored, in the existing two columns. */
const columns = (card: GoalCard) => {
  const goal = goals[card]();
  return goal.kind === "no_measurable_impact"
    ? { expected_impact: null, no_measurable_impact_reason: goal.reason }
    : { expected_impact: goal, no_measurable_impact_reason: null };
};

describe("New Request", () => {
  it("refuses to review a Request whose goal hasn't been chosen, with “Choose a goal”", async () => {
    expect((await file(null)).reviewed).toMatchObject({
      success: false,
      error: { code: "validation", field: "expectedImpact", message: "Choose a goal" },
    });
  });

  it.each(CARDS)("saves a %s goal in the existing format and reopens on its card", async (card) => {
    const { id } = await file(goals[card]());
    if (!id) throw new Error("Not saved");
    expect(await stored(id)).toEqual(columns(card));
    expect(await reopened(id)).toEqual({ card, expectedImpact: goals[card]() });
  });
});

describe("Edit Request", () => {
  it.each(CARDS.flatMap((from) => CARDS.filter((to) => to !== from).map((to) => [from, to] as const)))(
    "switches a saved %s goal to %s: only the chosen card's goal is stored",
    async (from, to) => {
      const { id } = await file(goals[from]());
      if (!id) throw new Error("Not saved");
      expect(await saveGoal(id, goals[to]())).toEqual({ success: true });
      expect(await stored(id)).toEqual(columns(to));
      expect((await reopened(id)).card).toBe(to);
    },
  );
});

describe("Set the goal", () => {
  it.each(CARDS)(
    "the Member who took on a Guest submission sets a %s goal, which reopens on its card",
    async (card) => {
      as(GUEST);
      const { id } = await file(null);
      if (!id) throw new Error("Guest submission not saved");
      as(MEMBER);
      const { takeOnGuestSubmission } = await import("./take-on-actions");
      const [{ agreement_revision }] = await sql`select agreement_revision from requests where id=${id}`;
      expect(
        await takeOnGuestSubmission({
          orgId: ORG,
          requestId: id,
          expectedRevision: agreement_revision,
          operationId: randomUUID(),
        }),
      ).toMatchObject({ success: true });
      expect((await reopened(id)).card).toBeNull();
      expect(await saveGoal(id, goals[card]())).toEqual({ success: true });
      expect(await stored(id)).toEqual(columns(card));
      expect(await reopened(id)).toEqual({ card, expectedImpact: goals[card]() });
    },
  );
});
