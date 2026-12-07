import { randomUUID } from "node:crypto";

import { e2eDatabase, getTestWorkspaceId } from "./helpers/cleanup";

/** The Requests request-pane-finish.spec.ts walks (#281): a measured goal, or No measurable impact. */

const plan = {
  kind: "measurement",
  version: 4,
  primary: { key: "conversion", name: "", unit: "percent", current: 62, target: 80, noBaseline: false, check: "" },
  measurement: {
    audience: "all",
    audienceName: "",
    platform: "all",
    platformName: "",
    windowDays: 14,
    exactDates: false,
    startDate: "",
    endDate: "",
  },
  guardrails: [],
};

type Seed = {
  status?: "open" | "in_progress" | "done";
  priority?: string;
  noMeasurableImpact?: boolean;
  problem?: string;
  comment?: string;
};

export async function seedRequest(userId: string, title: string, seed: Seed = {}) {
  const orgId = await getTestWorkspaceId(userId);
  const sql = e2eDatabase();
  const id = randomUUID();
  const status = seed.status ?? "open";
  // Picked up 40 days ago at midday UTC, so a release on the pickup day already has its result due; Done an hour ago.
  const now = new Date();
  const pickedUp = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 40, 12));
  try {
    await sql`INSERT INTO requests ${sql({
      id,
      org_id: orgId,
      title,
      status,
      created_by: userId,
      priority: seed.priority ?? "none",
      description: "Checkout asks for the card again.",
      classification: "hybrid",
      reframed_problem: seed.problem ?? "Returning customers give up when checkout asks for their card again.",
      extracted_solution: "Offer the saved card on the review step.",
      assigned_to: status === "open" ? null : userId,
      created_at: new Date(pickedUp.getTime() - 86_400_000).toISOString(),
      picked_up_at: status === "open" ? null : pickedUp.toISOString(),
      done_at: status === "done" ? new Date(Date.now() - 3_600_000).toISOString() : null,
      ...(seed.noMeasurableImpact
        ? { no_measurable_impact_reason: "Renames the checkout labels; nothing a shopper does changes." }
        : // #534: a measured Open Request needs a PRD before pickup.
          { expected_impact: sql.json(plan as never), prd_url: "https://docs.example.test/prd" }),
    })}`;
    if (seed.comment)
      await sql`INSERT INTO comments (request_id, author_id, body) VALUES (${id}, ${userId}, ${seed.comment})`;
    return id;
  } finally {
    await sql.end();
  }
}
