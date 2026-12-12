import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { VIEWER_REFUSAL, type WorkspacePermission } from "@/lib/auth-guard";
import { standardMetric, type StandardMetricAnswers, type StandardMetricKey } from "@/lib/standard-metrics";
import { requireTestDatabase } from "@/test/test-database";

// #529: Standard metrics. The popup's choices offer all seven to Members and Admins only, and the answers save an
// ordinary Metric definition through the popup's Standard metric action (or Settings → Metrics' one), which builds the
// definition from the answers on the server (2026-12-12). Seam: those actions, called directly on the real test
// database with the session seam faked; the saved row is read back by SQL. The expected names and counting lines are
// #495's table.
const ORG = "org_standard_metrics";
const MEMBER = "user_standard_metrics";
const session = vi.hoisted(() => ({ userId: "user_standard_metrics", orgId: "org_standard_metrics", role: "member" }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/session", () => ({ readSession: async () => ({ ...session }) }));

let sql: ReturnType<typeof postgres>;
const as = (role: WorkspacePermission) => Object.assign(session, { userId: MEMBER, orgId: ORG, role });
/** What a person's answers to a Standard metric send, the suggested name kept unless `name` is given. */
const answered = (
  key: StandardMetricKey,
  answers: string[],
  choice: { unit?: "seconds" | "minutes"; name?: string } = {},
): StandardMetricAnswers => ({ key, answers, ...choice });
const actions = () => import("./metric-actions");
const fromPopup = async (values: StandardMetricAnswers) =>
  (await actions()).addPredictionStandardMetric(values, { orgId: ORG });
const fromSettings = async (values: StandardMetricAnswers) =>
  (await import("../settings/metrics/actions")).addStandardMetricDefinition(values, { orgId: ORG });
const saved = (name: string) =>
  sql`select name, unit, how_counted from metric_definitions where org_id=${ORG} and name=${name} order by created_at`;

beforeAll(async () => {
  requireTestDatabase(process.env.DATABASE_URL);
  sql = postgres(process.env.DATABASE_URL!, { max: 1, prepare: false });
  await sql`insert into organizations (id,name,slug) values (${ORG},'Standard metrics','standard-metrics')`;
  await sql`insert into profiles (id,full_name,email) values (${MEMBER},'Sam Standard','standard-metrics@example.test')`;
});
beforeEach(() => as("member"));
afterAll(async () => {
  if (!sql) return;
  await sql`delete from organizations where id=${ORG}`;
  await sql`delete from profiles where id=${MEMBER}`;
  await sql.end();
});

describe("the popup's choices", () => {
  // 2026-12-12: the per-person switches are gone, so a row in the old switches table hides nothing.
  it("offer all seven Standard metrics to Members and Admins, in #495's order", async () => {
    await sql`insert into standard_metrics_switched_off (org_id,user_id,metric_key) values (${ORG},${MEMBER},'csat')`;
    for (const role of ["member", "admin"] as const) {
      as(role);
      const choices = await (await actions()).listPredictionMetrics({ impact: null }, { orgId: ORG });
      if ("error" in choices) throw new Error(choices.error);
      expect(choices.standardMetrics.map((key) => standardMetric(key).name)).toEqual([
        "Task completion rate",
        "Time on task",
        "Error rate",
        "Conversion rate",
        "Feature adoption rate",
        "CSAT",
        "Retention rate",
      ]);
    }
  });

  it("leave them out for Viewers and Guests", async () => {
    for (const role of ["viewer", "guest"] as const) {
      as(role);
      const choices = await (await actions()).listPredictionMetrics({ impact: null }, { orgId: ORG });
      expect(choices).toMatchObject({ standardMetrics: [], canCreateMetrics: false });
    }
  });
});

describe("adding from a Standard metric", () => {
  const table: [StandardMetricKey, string[], string, string, string][] = [
    [
      "task_completion",
      ["Checkout"],
      "Checkout task completion rate",
      "percent",
      "Percentage of people who start checkout and finish it, in the measurement period. Each person counts once.",
    ],
    [
      "time_on_task",
      ["Checkout"],
      "Checkout time on task",
      "minutes",
      "Median time from starting checkout to finishing it, in minutes. Unfinished attempts don’t count.",
    ],
    [
      "error_rate",
      ["Checkout"],
      "Checkout error rate",
      "percent",
      "Percentage of checkout attempts that show an error, in the measurement period.",
    ],
    [
      "conversion",
      ["Visit", "Sign-up"],
      "Visit to sign-up conversion rate",
      "percent",
      "Percentage of people at “Visit” who reach “Sign-up”, in the measurement period. Each person counts once.",
    ],
    [
      "feature_adoption",
      ["Saved views"],
      "Saved views adoption rate",
      "percent",
      "Percentage of active people who use Saved views at least once in the measurement period.",
    ],
    [
      "csat",
      ["Support chat"],
      "Support chat CSAT",
      "percent",
      "Percentage of answers to the support chat survey that are 4 or 5 out of 5, in the measurement period.",
    ],
    [
      "retention",
      ["30"],
      "30-day retention rate",
      "percent",
      "Of the people who first use the product in a period, the percentage who use it again 30 days later.",
    ],
  ];
  it.each(table)(
    "%s saves #495's name, unit and counting line from the popup",
    async (key, answers, name, unit, line) => {
      expect(await fromPopup(answered(key, answers))).toMatchObject({ ok: true, existing: false });
      expect(await saved(name)).toEqual([{ name, unit, how_counted: line }]);
    },
  );

  it("Time on task in seconds, and Retention rate's days, reach the name and counting line", async () => {
    await fromPopup(answered("time_on_task", ["  creating a   project "], { unit: "seconds" }));
    expect(await saved("Creating a project time on task")).toEqual([
      {
        name: "Creating a project time on task",
        unit: "seconds",
        how_counted:
          "Median time from starting creating a project to finishing it, in seconds. Unfinished attempts don’t count.",
      },
    ]);
    await fromPopup(answered("retention", ["7"]));
    expect(await saved("7-day retention rate")).toEqual([
      expect.objectContaining({
        how_counted:
          "Of the people who first use the product in a period, the percentage who use it again 7 days later.",
      }),
    ]);
  });

  it("keeps a name the person typed over the suggestion, and saves the same way from Settings → Metrics", async () => {
    expect(await fromSettings(answered("error_rate", ["Invoice upload"], { name: "Upload failures" }))).toMatchObject({
      ok: true,
    });
    expect(await saved("Upload failures")).toEqual([
      {
        name: "Upload failures",
        unit: "percent",
        how_counted: "Percentage of invoice upload attempts that show an error, in the measurement period.",
      },
    ]);
  });

  it("returns the active definition a suggested name already has, and makes no second one", async () => {
    const first = await fromPopup(answered("csat", ["Onboarding"]));
    if (!("ok" in first)) throw new Error(first.error);
    expect(await fromPopup(answered("csat", ["onboarding"]))).toEqual({
      ok: true,
      existing: true,
      metric: first.metric,
    });
    expect(await saved("Onboarding CSAT")).toHaveLength(1);
  });

  it("makes a new definition when the only one with the name is archived", async () => {
    const first = await fromPopup(answered("feature_adoption", ["Bulk edit"]));
    if (!("ok" in first)) throw new Error(first.error);
    as("admin");
    expect(
      await (await import("../settings/metrics/actions")).archiveMetricDefinition(
        { id: first.metric.id },
        { orgId: ORG },
      ),
    ).toMatchObject({ ok: true });
    as("member");
    const again = await fromPopup(answered("feature_adoption", ["Bulk edit"]));
    expect(again).toMatchObject({
      ok: true,
      existing: false,
      metric: { name: "Bulk edit adoption rate", archived: false },
    });
    if (!("ok" in again)) throw new Error(again.error);
    expect(again.metric.id).not.toBe(first.metric.id);
    expect(await saved("Bulk edit adoption rate")).toHaveLength(2);
  });

  it("refuses Viewers and Guests in both places, and saves nothing", async () => {
    const values = answered("conversion", ["Pricing page", "Trial started"]);
    as("viewer");
    expect(await fromPopup(values)).toEqual({ error: VIEWER_REFUSAL });
    expect(await fromSettings(values)).toEqual({ error: VIEWER_REFUSAL });
    as("guest");
    expect(await fromPopup(values)).toEqual({
      error: "Guests can’t add metrics to the Metrics library. Pick one that’s there, or ask a Member to add it.",
    });
    expect(await fromSettings(values)).toEqual({ error: "You can’t change the Metrics library in this workspace." });
    expect(await saved("Pricing page to trial started conversion rate")).toHaveLength(0);
  });
});
