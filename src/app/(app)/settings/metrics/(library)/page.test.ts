/**
 * #196: Settings → Metrics as the server renders it, with the library read from the real test database.
 * The session's workspace and role are faked. Since 2026-12-12 it has two sections, Standard metrics then Custom
 * metrics; only Admins create their own metrics and see archived ones.
 */
import { renderToStaticMarkup } from "react-dom/server";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { seedStarterMetrics } from "@/test/starter-metrics";
import { requireTestDatabase } from "@/test/test-database";
import type { WorkspaceContext } from "@/lib/ensure-workspace";

const ORG = "org_metrics_page";
const session = vi.hoisted(() => ({ workspace: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/ensure-workspace", () => ({ getWorkspace: async () => session.workspace }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
  usePathname: () => "/settings/metrics",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/settings/workspace-members-loader", () => ({ WorkspaceMembersLoader: () => null }));
vi.mock("../../profile/account-panels", () => ({ accountPanels: async () => ({}) }));
vi.mock("../../profile/profile-form", () => ({ ProfileForm: () => null }));
vi.mock("../../profile/theme-preference", () => ({ ThemePreference: () => null }));

const as = (role: WorkspaceContext["role"]): WorkspaceContext => ({
  userId: `user_metrics_page_${role}`,
  orgId: ORG,
  role,
  profileRole: "pm",
  fullName: "Pat",
  email: "pat@example.test",
  workspaceName: "Metrics page",
});
const open = async (section?: string) => {
  const { default: MetricsPage } = await import("./page");
  return renderToStaticMarkup(await MetricsPage({ searchParams: Promise.resolve(section ? { section } : {}) }));
};
const openArchived = async () => {
  const { default: MetricsPage } = await import("./page");
  return renderToStaticMarkup(await MetricsPage({ searchParams: Promise.resolve({ show: "archived" }) }));
};
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
/** One section of the page, by its heading's id: from its `<section>` to the next one's. */
const group = (html: string, id: string) => {
  const start = html.lastIndexOf("<section", html.indexOf(`<h3 id="${id}">`));
  const end = html.indexOf("</section>", start);
  return html.slice(start, end);
};
/** The Standard metrics' rows: each name and line, and whether it has its Add. */
const standardRows = (html: string) =>
  [...group(html, "standard-metrics").matchAll(/<strong[^>]*>([^<]*)<\/strong><p[^>]*>([^<]*)<\/p>/g)].map((match) => [
    match[1],
    match[2],
  ]);
/** The Standard metrics' Add buttons, by the name each says it adds. */
const standardAdds = (html: string) =>
  (group(html, "standard-metrics").match(/<button[\s\S]*?<\/button>/g) ?? [])
    .map((button) => text(button).trim())
    .map((label) => label.replace(/^Add /, ""));
const customNames = (html: string) =>
  [...group(html, "custom-metrics").matchAll(/<h4[^>]*>(?:<a[^>]*>)?([^<]*)/g)].map((match) => match[1]);
const ADD_METRIC = /<button[^>]*>[\s\S]*?Add metric[\s\S]*?<\/button>/;
const SEVEN = [
  ["Task completion rate", "How many people who start a task finish it."],
  ["Time on task", "How long a task takes, start to finish."],
  ["Error rate", "How many attempts at a task hit an error."],
  ["Conversion rate", "How many people who reach one step go on to the next."],
  ["Feature adoption rate", "How many active people use a feature."],
  ["CSAT", "How many people answer 4 or 5 to “How satisfied are you?”"],
  ["Retention rate", "How many new people come back after a set number of days."],
];
const visibleSections = (html: string) =>
  [...html.matchAll(/<section id="settings-([\w-]+)"([^>]*)>/g)]
    .filter((match) => !match[2].includes("hidden"))
    .map((match) => match[1]);

let connection: ReturnType<typeof postgres>;
beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL!);
  requireTestDatabase(process.env.DATABASE_URL);
  connection = postgres(url.toString(), { max: 1, prepare: false });
  await connection`insert into organizations (id,name,slug) values (${ORG},'Metrics page','metrics-page')`;
  // A workspace from before #530, which still has the starter metrics.
  await seedStarterMetrics(connection, ORG);
});
afterAll(async () => {
  if (!connection) return;
  await connection`delete from organizations where id = ${ORG}`;
  await connection`delete from profiles where id = 'user_metrics_page_archiver'`;
  await connection.end();
});
beforeEach(() => {
  session.workspace = as("member");
});

describe("Settings → Metrics", () => {
  it.each(["admin", "member", "viewer"] as const)(
    "shows a %s two sections, Standard metrics then Custom metrics, and nothing else",
    async (role) => {
      session.workspace = as(role);
      const html = await open();
      expect(visibleSections(html)).toEqual(["metrics"]);
      const start = html.indexOf('<section id="settings-metrics"');
      const next = html.indexOf('<section id="settings-', start + 1);
      const metrics = html.slice(start, next < 0 ? undefined : next);
      const headings = [...metrics.matchAll(/<h3 id="([\w-]+)">([^<]*)<\/h3>/g)].map((match) => [match[1], match[2]]);
      expect(headings).toEqual([
        ["standard-metrics", "Standard metrics"],
        ["custom-metrics", "Custom metrics"],
      ]);
      expect(text(group(html, "standard-metrics"))).toContain("Standard metrics Add one to use it on Requests.");
      expect(text(group(html, "custom-metrics"))).toContain(
        "Custom metrics Metrics your workspace has added. Pick them on any Request.",
      );
      expect(html).not.toMatch(/Metric definitions|Pass\/fail checks|industry|Only you see/i);
      expect(html).not.toContain('role="switch"');
    },
  );

  it.each(["member", "admin"] as const)(
    "lists the seven Standard metrics with their lines, each with an Add, for a %s",
    async (role) => {
      session.workspace = as(role);
      const html = await open();
      expect(standardRows(html)).toEqual(SEVEN);
      expect(standardAdds(html)).toEqual(SEVEN.map(([name]) => name));
    },
  );

  it("lists the seven Standard metrics to a Viewer with no Add", async () => {
    session.workspace = as("viewer");
    const html = await open();
    expect(standardRows(html)).toEqual(SEVEN);
    expect(standardAdds(html)).toEqual([]);
  });

  it.each(["admin", "member", "viewer"] as const)(
    "shows a %s the workspace's own metrics under Custom metrics, with unit and how it's counted",
    async (role) => {
      session.workspace = as(role);
      const html = await open();
      expect(customNames(html)).toEqual([
        "Action count",
        "Conversion rate",
        "Customer satisfaction",
        "Feature adoption rate",
        "Median time to convert",
        "Support contact rate",
        "User error rate",
      ]);
      const custom = group(html, "custom-metrics");
      expect(custom).toMatch(
        /<h4[^>]*><a[^>]*href="\/settings\/metrics\/[0-9a-f-]{36}"[^>]*>Conversion rate<\/a><\/h4>/,
      );
      expect(custom).toMatch(/<span[^>]*>Percentage<\/span>/);
      expect(custom).toMatch(/<span[^>]*>Seconds<\/span>/);
      expect(custom).toMatch(/<span[^>]*>Count<\/span>/);
      expect(custom).toContain("Median time from starting the step to finishing it.");
      expect(custom).toContain('aria-label="Custom metrics"');
      expect(html).not.toContain("Add source");
    },
  );

  // 2026-12-12: only Admins create their own metrics and see archived ones.
  it("offers an Admin 'Add metric' on the Custom metrics heading's line, and 'Show archived' at the bottom", async () => {
    session.workspace = as("admin");
    const custom = group(await open(), "custom-metrics");
    // 2026-12-12 (#587 review): the button is in the group's header, and the card starts with the first metric.
    const header = custom.slice(0, custom.indexOf("</header>"));
    expect(header).toContain('<h3 id="custom-metrics">Custom metrics</h3>');
    expect(header).toMatch(ADD_METRIC);
    const card = custom.slice(custom.indexOf("</header>"));
    expect(card).not.toMatch(ADD_METRIC);
    expect(text(card).trim()).toMatch(/^Action count /);
    expect(custom).toMatch(/<a[^>]*href="\/settings\/metrics\?show=archived"[^>]*>Show archived<\/a>/);
    expect(custom.indexOf("Show archived")).toBeGreaterThan(custom.indexOf("User error rate"));
  });

  it.each(["member", "viewer"] as const)("offers a %s no 'Add metric' and no 'Show archived'", async (role) => {
    session.workspace = as(role);
    const html = await open();
    expect(html).not.toMatch(ADD_METRIC);
    expect(text(group(html, "custom-metrics")).trim()).toMatch(
      /^Custom metrics Metrics your workspace has added\. Pick them on any Request\. Action count /,
    );
    expect(html).not.toContain("Show archived");
  });

  it("shows a new workspace an empty Custom metrics, with the Standard metrics above (#530)", async () => {
    await connection`insert into organizations (id,name,slug) values ('org_metrics_page_new','New','metrics-page-new')`;
    try {
      session.workspace = { ...as("admin"), orgId: "org_metrics_page_new" };
      const html = await open();
      expect(text(group(html, "custom-metrics"))).toContain("No metrics yet");
      expect(customNames(html)).toEqual([]);
      expect(standardRows(html)).toEqual(SEVEN);
      expect(html).toMatch(ADD_METRIC);
      expect(await connection`select id from metric_definitions where org_id = 'org_metrics_page_new'`).toHaveLength(0);
    } finally {
      await connection`delete from organizations where id = 'org_metrics_page_new'`;
    }
  });

  it("follows a section in the address, as the other Settings pages do", async () => {
    expect(visibleSections(await open("profile"))).toEqual(["profile"]);
  });

  it("adds archived metrics under the rest for an Admin who asks, with 'Hide archived'; a Member who asks sees none", async () => {
    const { listMetricDefinitions } = await import("@/lib/metrics-library");
    const { archiveMetricDefinition } = await import("@/lib/metrics-library-edits");
    await connection`insert into profiles (id,full_name,email) values ('user_metrics_page_archiver','Archiver','archiver@example.test') on conflict do nothing`;
    const action = (await listMetricDefinitions({ orgId: ORG })).find(
      (definition) => definition.name === "Action count",
    )!;
    await archiveMetricDefinition({ orgId: ORG }, "user_metrics_page_archiver", action.id);
    session.workspace = as("admin");
    const shown = await open();
    expect(customNames(shown)).not.toContain("Action count");
    expect(customNames(shown)).toContain("Conversion rate");
    const archived = await openArchived();
    expect(customNames(archived).at(-1)).toBe("Action count");
    expect(customNames(archived).slice(0, -1)).not.toContain("Action count");
    expect(archived).toContain('aria-label="Archived metrics"');
    expect(archived).toMatch(/<a[^>]*href="\/settings\/metrics"[^>]*>Hide archived<\/a>/);
    session.workspace = as("member");
    expect(customNames(await openArchived())).not.toContain("Action count");
  });

  it("explains an empty archived list (#197)", async () => {
    await connection`insert into organizations (id,name,slug) values ('org_metrics_page_empty','Empty','metrics-page-empty') on conflict do nothing`;
    session.workspace = { ...as("admin"), orgId: "org_metrics_page_empty" };
    const html = await openArchived();
    expect(html).toContain("No archived metrics");
    await connection`delete from organizations where id = 'org_metrics_page_empty'`;
  });

  // #210: a Viewer reads the Metrics library and changes nothing in it.
  it("shows a Viewer nothing to add or edit, and no Members section", async () => {
    session.workspace = as("viewer");
    const html = await open();
    expect(html).not.toMatch(ADD_METRIC);
    expect(html).not.toContain("Add how it’s counted");
    expect(html).not.toContain('id="settings-members"');
    expect(html).not.toContain('id="settings-inbox-delivery"');
  });

  it("keeps a guest out", async () => {
    session.workspace = as("guest");
    await expect(open()).rejects.toThrow("redirect:/");
  });

  // Signed out, or with no workspace: src/app/member-less-visitors.test.ts.
});
