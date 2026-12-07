import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkspacePermission } from "@/lib/auth-guard";
import type { StandardMetricKey } from "@/lib/standard-metrics";
import { requireTestDatabase } from "@/test/test-database";

// #531: each person's Standard metric switches in Settings → Metrics (#510). Seam: the switch action and the popup's
// choices (`listPredictionMetrics`), called directly on the real test database with the session seam faked. The
// person, role and workspace come from the session and the page's `orgId`, never from the action's arguments.
const ORG = "org_standard_switches";
const OTHER_ORG = "org_standard_switches_other";
const SAM = "user_standard_switches_sam";
const ALEX = "user_standard_switches_alex";
const session = vi.hoisted(() => ({ userId: "", orgId: "", role: "member" }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/session", () => ({ readSession: async () => ({ ...session }) }));

let sql: ReturnType<typeof postgres>;
const as = (userId: string, role: WorkspacePermission = "member", orgId = ORG) =>
  Object.assign(session, { userId, orgId, role });
const flip = async (key: StandardMetricKey | string, on: boolean, orgId = ORG) =>
  (await import("./standard-metric-switch-actions")).setStandardMetricSwitch({ key, on } as never, { orgId });
/** The Standard metrics the signed-in person's popup offers in `orgId`. */
async function popupStandards(orgId = ORG) {
  const choices = await (await import("../../intake/metric-actions")).listPredictionMetrics(
    { impact: null },
    { orgId },
  );
  if ("error" in choices) throw new Error(choices.error);
  return choices.standardMetrics;
}
const ALL_SEVEN = [
  "task_completion",
  "time_on_task",
  "error_rate",
  "conversion",
  "feature_adoption",
  "csat",
  "retention",
];

beforeAll(async () => {
  requireTestDatabase(process.env.DATABASE_URL);
  sql = postgres(process.env.DATABASE_URL!, { max: 1, prepare: false });
  await sql`insert into organizations (id,name,slug) values (${ORG},'Switches','standard-switches'), (${OTHER_ORG},'Other','standard-switches-other')`;
  await sql`insert into profiles (id,full_name,email) values (${SAM},'Sam','sam@standard-switches.test'), (${ALEX},'Alex','alex@standard-switches.test')`;
});
beforeEach(async () => {
  await sql`delete from standard_metrics_switched_off where org_id in (${ORG}, ${OTHER_ORG})`;
  as(SAM);
});
afterAll(async () => {
  if (!sql) return;
  await sql`delete from organizations where id in (${ORG}, ${OTHER_ORG})`;
  await sql`delete from profiles where id in (${SAM}, ${ALEX})`;
  await sql.end();
});

describe("a Standard metric switch", () => {
  it("starts on: with nothing stored, the popup offers all seven", async () => {
    expect(await popupStandards()).toEqual(ALL_SEVEN);
  });

  it("switched off, leaves the person's own popup in this workspace, and switched on again comes back", async () => {
    expect(await flip("csat", false)).toEqual({ ok: true });
    expect(await popupStandards()).toEqual(ALL_SEVEN.filter((key) => key !== "csat"));
    expect(await flip("csat", true)).toEqual({ ok: true });
    expect(await popupStandards()).toEqual(ALL_SEVEN);
  });

  it("can be flipped to where it already is, with no change", async () => {
    expect(await flip("retention", false)).toEqual({ ok: true });
    expect(await flip("retention", false)).toEqual({ ok: true });
    expect(await popupStandards()).not.toContain("retention");
    expect(await flip("time_on_task", true)).toEqual({ ok: true });
    expect(await popupStandards()).toEqual(ALL_SEVEN.filter((key) => key !== "retention"));
  });

  it("leaves another person, and the same person in another workspace, unaffected", async () => {
    await flip("conversion", false);
    await flip("error_rate", false);
    as(ALEX, "admin");
    expect(await popupStandards()).toEqual(ALL_SEVEN);
    as(SAM, "member", OTHER_ORG);
    expect(await popupStandards(OTHER_ORG)).toEqual(ALL_SEVEN);
    as(SAM);
    expect(await popupStandards()).toEqual([
      "task_completion",
      "time_on_task",
      "feature_adoption",
      "csat",
      "retention",
    ]);
  });

  it("works the same for an Admin", async () => {
    as(ALEX, "admin");
    expect(await flip("feature_adoption", false)).toEqual({ ok: true });
    expect(await popupStandards()).not.toContain("feature_adoption");
  });

  it("is refused for a Viewer and a Guest, and changes nothing", async () => {
    for (const role of ["viewer", "guest"] as const) {
      as(SAM, role);
      expect(await flip("csat", false)).toHaveProperty("error");
    }
    as(SAM);
    expect(await popupStandards()).toEqual(ALL_SEVEN);
  });

  it("is refused for a workspace that isn't the session's, whatever the page says", async () => {
    expect(await flip("csat", false, OTHER_ORG)).toHaveProperty("error");
    as(SAM, "member", OTHER_ORG);
    expect(await popupStandards(OTHER_ORG)).toEqual(ALL_SEVEN);
  });

  it("refuses a key that isn't a Standard metric", async () => {
    expect(await flip("nps", false)).toHaveProperty("error");
    expect(await flip("csat", "no" as never)).toHaveProperty("error");
    expect(await popupStandards()).toEqual(ALL_SEVEN);
  });

  it("takes the person from the session, never from the arguments", async () => {
    const actions = await import("./standard-metric-switch-actions");
    await actions.setStandardMetricSwitch({ key: "csat", on: false, userId: ALEX, orgId: OTHER_ORG } as never, {
      orgId: ORG,
    });
    expect(await popupStandards()).not.toContain("csat");
    as(ALEX, "admin");
    expect(await popupStandards()).toEqual(ALL_SEVEN);
    as(ALEX, "admin", OTHER_ORG);
    expect(await popupStandards(OTHER_ORG)).toEqual(ALL_SEVEN);
  });
});
