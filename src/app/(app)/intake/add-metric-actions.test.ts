import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { blankGuide, buildMetricDefinition, chooseKind, type MetricGuide } from "@/components/metrics/guided-metric";
import { VIEWER_REFUSAL, type WorkspacePermission } from "@/lib/auth-guard";
import { requireTestDatabase } from "@/test/test-database";

// #528: the one-page Add saves through the popup's add action and Settings → Metrics' add action. Seam: those actions,
// called directly on the real test database with the session seam faked; the saved row is read back by SQL. Since
// 2026-12-12 only Admins create their own metrics this way; Members add Standard metrics.
const ORG = "org_one_page_add";
const MEMBER = "user_one_page_add";
const session = vi.hoisted(() => ({ userId: "user_one_page_add", orgId: "org_one_page_add", role: "member" }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/session", () => ({ readSession: async () => ({ ...session }) }));

let sql: ReturnType<typeof postgres>;
const as = (role: WorkspacePermission) => Object.assign(session, { userId: MEMBER, orgId: ORG, role });
/** What a person's answers on the one-page Add send, defaults left as they are unless changed. */
function answered(kind: string, answers: Partial<MetricGuide>) {
  const result = buildMetricDefinition({ ...chooseKind(blankGuide, kind), ...answers });
  if (!result.ok) throw new Error(JSON.stringify(result.fields));
  return result.values;
}
const fromPopup = async (values: ReturnType<typeof answered>) =>
  (await import("./metric-actions")).addPredictionMetric(values, { orgId: ORG });
const fromSettings = async (values: ReturnType<typeof answered>) =>
  (await import("../settings/metrics/actions")).addMetricDefinition(values, { orgId: ORG });
const saved = (name: string) =>
  sql`select name, unit, how_counted from metric_definitions where org_id=${ORG} and name=${name}`;

beforeAll(async () => {
  requireTestDatabase(process.env.DATABASE_URL);
  sql = postgres(process.env.DATABASE_URL!, { max: 1, prepare: false });
  await sql`insert into organizations (id,name,slug) values (${ORG},'One-page Add','one-page-add')`;
  await sql`insert into profiles (id,full_name,email) values (${MEMBER},'Ada Adder','one-page-add@example.test')`;
});
beforeEach(() => as("admin"));
afterAll(async () => {
  if (!sql) return;
  await sql`delete from organizations where id=${ORG}`;
  await sql`delete from profiles where id=${MEMBER}`;
  await sql.end();
});

describe("adding from the one-page Add", () => {
  it("saves a Metric definition with its name, unit and plain counting line from the popup", async () => {
    const values = answered("completion", {
      name: "Checkout completion rate",
      start: "Someone opens checkout",
      end: "They pay",
    });
    expect(await fromPopup(values)).toMatchObject({ ok: true, existing: false });
    expect(await saved("Checkout completion rate")).toEqual([
      {
        name: "Checkout completion rate",
        unit: "percent",
        how_counted:
          "Percentage of people who go from “Someone opens checkout” to “They pay” within 7 days. Each person counts once.",
      },
    ]);
  });

  it("saves the same way from Settings → Metrics, with a changed default", async () => {
    const values = answered("time", {
      name: "Checkout time",
      start: "Someone opens checkout",
      end: "They pay",
      unit: "seconds",
    });
    expect(await fromSettings(values)).toMatchObject({ ok: true });
    expect(await saved("Checkout time")).toEqual([
      {
        name: "Checkout time",
        unit: "seconds",
        how_counted:
          "Median time from “Someone opens checkout” to “They pay”, in seconds. Unfinished attempts don’t count.",
      },
    ]);
  });

  it("returns the active definition a name already has, and makes no second one", async () => {
    const first = await fromPopup(answered("count", { name: "Orders placed", event: "An order is placed" }));
    if (!("ok" in first)) throw new Error(first.error);
    const again = await fromPopup(answered("count", { name: "orders  placed", event: "Checkout ends" }));
    expect(again).toEqual({ ok: true, existing: true, metric: first.metric });
    expect(
      await sql`select id from metric_definitions where org_id=${ORG} and lower(name)='orders placed'`,
    ).toHaveLength(1);
  });

  it("refuses Members, Viewers and Guests in both places, and saves nothing", async () => {
    const values = answered("count", { name: "Refused metric", event: "Something happens" });
    as("member");
    const adminsOnly = {
      error: "Only Admins can create metrics. Add a Standard metric, or ask an Admin to create it.",
    };
    expect(await fromPopup(values)).toEqual(adminsOnly);
    expect(await fromSettings(values)).toEqual(adminsOnly);
    as("viewer");
    expect(await fromPopup(values)).toEqual({ error: VIEWER_REFUSAL });
    expect(await fromSettings(values)).toEqual({ error: VIEWER_REFUSAL });
    as("guest");
    expect(await fromPopup(values)).toEqual({
      error: "Guests can’t add metrics to the Metrics library. Pick one that’s there, or ask a Member to add it.",
    });
    expect(await fromSettings(values)).toEqual({ error: "You can’t change the Metrics library in this workspace." });
    expect(await saved("Refused metric")).toHaveLength(0);
  });
});
