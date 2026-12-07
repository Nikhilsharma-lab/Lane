/**
 * #531: Settings → Metrics' "Standard metrics" group as the server renders it, with each person's switches read from
 * the real test database. The session's workspace and role are faked.
 */
import { renderToStaticMarkup } from "react-dom/server";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { requireTestDatabase } from "@/test/test-database";
import type { WorkspaceContext } from "@/lib/ensure-workspace";

const ORG = "org_standard_switches_page";
const OTHER_ORG = "org_standard_switches_page_other";
const session = vi.hoisted(() => ({ workspace: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/ensure-workspace", () => ({ getWorkspace: async () => session.workspace }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  usePathname: () => "/settings/metrics",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/settings/workspace-members-loader", () => ({ WorkspaceMembersLoader: () => null }));
vi.mock("../../profile/account-panels", () => ({ accountPanels: async () => ({}) }));
vi.mock("../../profile/profile-form", () => ({ ProfileForm: () => null }));
vi.mock("../../profile/theme-preference", () => ({ ThemePreference: () => null }));

const person = (userId: string, role: WorkspaceContext["role"], orgId = ORG): WorkspaceContext => ({
  userId,
  orgId,
  role,
  profileRole: "pm",
  fullName: "Pat",
  email: `${userId}@example.test`,
  workspaceName: "Standard switches",
});
async function open(workspace: WorkspaceContext) {
  session.workspace = workspace;
  const { default: MetricsPage } = await import("./page");
  return renderToStaticMarkup(await MetricsPage({ searchParams: Promise.resolve({}) }));
}
/** The switches the page shows, by name, and which are off. */
const switches = (html: string) =>
  [...html.matchAll(/<button[^>]*role="switch"[^>]*>/g)].map((match) => ({
    name: /aria-label="([^"]*)"/.exec(match[0])?.[1],
    on: /aria-checked="true"/.test(match[0]),
  }));
const SEVEN = [
  "Task completion rate",
  "Time on task",
  "Error rate",
  "Conversion rate",
  "Feature adoption rate",
  "CSAT",
  "Retention rate",
];

let connection: ReturnType<typeof postgres>;
beforeAll(async () => {
  requireTestDatabase(process.env.DATABASE_URL);
  connection = postgres(process.env.DATABASE_URL!, { max: 1, prepare: false });
  await connection`insert into organizations (id,name,slug) values (${ORG},'Standard switches','standard-switches-page'), (${OTHER_ORG},'Other','standard-switches-page-other')`;
  await connection`insert into profiles (id,full_name,email) values ('user_switches_page_sam','Sam','sam@switches-page.test'), ('user_switches_page_alex','Alex','alex@switches-page.test')`;
  // Sam switched CSAT off in this workspace and Error rate off in another; Alex switched Time on task off here.
  await connection`insert into standard_metrics_switched_off (org_id,user_id,metric_key) values
    (${ORG},'user_switches_page_sam','csat'), (${OTHER_ORG},'user_switches_page_sam','error_rate'), (${ORG},'user_switches_page_alex','time_on_task')`;
});
afterAll(async () => {
  if (!connection) return;
  await connection`delete from organizations where id in (${ORG}, ${OTHER_ORG})`;
  await connection`delete from profiles where id in ('user_switches_page_sam','user_switches_page_alex')`;
  await connection.end();
});

describe("Settings → Metrics' Standard metric switches", () => {
  it.each(["member", "admin"] as const)("show a %s seven switches under the library, all on to start", async (role) => {
    const html = await open(person(`user_switches_page_${role}`, role));
    expect(html).toContain('<h3 id="standard-metrics">Standard metrics</h3>');
    expect(html.indexOf('id="standard-metrics"')).toBeGreaterThan(html.indexOf('id="metric-definitions"'));
    expect(switches(html)).toEqual(SEVEN.map((name) => ({ name, on: true })));
  });

  it("show the signed-in person's own switches in this workspace, and no one else's", async () => {
    const offFor = async (workspace: WorkspaceContext) =>
      switches(await open(workspace))
        .filter((row) => !row.on)
        .map((row) => row.name);
    expect(await offFor(person("user_switches_page_sam", "member"))).toEqual(["CSAT"]);
    expect(await offFor(person("user_switches_page_sam", "member", OTHER_ORG))).toEqual(["Error rate"]);
    expect(await offFor(person("user_switches_page_alex", "admin"))).toEqual(["Time on task"]);
  });

  it("are not shown to a Viewer", async () => {
    const html = await open(person("user_switches_page_sam", "viewer"));
    expect(html).toContain('id="metric-definitions"');
    expect(html).not.toContain("Standard metrics");
    expect(switches(html)).toEqual([]);
  });
});
