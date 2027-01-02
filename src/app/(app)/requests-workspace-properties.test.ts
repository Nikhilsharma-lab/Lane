import { beforeEach, describe, expect, it, vi } from "vitest";
import { RequestsWorkspace } from "./requests-workspace";
import { RequestDetailWorkspace } from "./request-detail-workspace";

// Exercise the real Drizzle query builder with a SQL recorder, never a connection.
const recorded = vi.hoisted(() => ({
  queries: [] as { sql: string; params: unknown[] }[],
  role: "member" as "member" | "viewer",
}));
vi.mock("@/db", async () => {
  const schema = await import("@/db/schema");
  const { drizzle } = await import("drizzle-orm/pg-proxy");
  return {
    ...schema,
    db: drizzle(
      async (sql, params) => {
        recorded.queries.push({ sql, params });
        return { rows: [] };
      },
      { schema },
    ),
  };
});
// #217: the first run has its own tests (first-run-actions.test.ts); this file reads only the list.
vi.mock("@/lib/first-run", () => ({ loadFirstRun: async () => null }));
// #219: saved views have their own tests (saved-view-actions.test.ts); the layout reads them once per render.
vi.mock("@/lib/data/saved-views", () => ({ loadSavedViews: async () => [] }));
vi.mock("@/lib/ensure-workspace", () => ({
  // Plan item 1.8: the page reads the session first, then runs its loaders in parallel.
  getMember: async () => ({ userId: "person_current", orgId: "org_visible", role: recorded.role }),
  getWorkspace: async () => ({ orgId: "org_visible", userId: "person_current", role: recorded.role }),
}));
vi.mock("./requests/[id]/actions", () => ({
  addComment: vi.fn(),
  pickUpRequest: vi.fn(),
  markDone: vi.fn(),
  getAttachmentDownloadUrl: vi.fn(),
}));

beforeEach(() => {
  recorded.queries = [];
  recorded.role = "member";
});

const REQUEST_ID = "00000000-0000-4000-8000-000000000001";
const orgParams = (query: { params: unknown[] }) => query.params.filter((value) => value === "org_visible");

describe("Request property reads preserve the workspace boundary", () => {
  it("reads the saved code in the list query instead of generating it from result order", async () => {
    await RequestsWorkspace();
    expect(recorded.queries).toHaveLength(1);
    expect(recorded.queries[0].sql).toContain('"requests"."request_number"');
    expect(recorded.queries[0].sql).toMatch(/where .*"requests"\."org_id" = \$\d+/);
  });

  it("loads active Requests under the cap and the latest finished ones in one statement, with no Project filter in SQL (plan item 1.7; #133)", async () => {
    await RequestsWorkspace();
    const [list] = recorded.queries;
    // Open and In progress, then Done, Measuring and Closed: the journey module's conditions (request-journey-sql.ts).
    expect(list.sql).toMatch(
      /^\(select .*"requests"\."status" = 'open'\) or .*"requests"\."status" = 'in_progress'.*limit \$\d+\) union all \(select .*"requests"\."status" = 'done'.*"requests"\."outcome_closure" is not null or "requests"\."exception_closure" is not null.*limit \$\d+\)$/,
    );
    expect(list.params).toEqual(expect.arrayContaining([201, 51]));
    for (const where of list.sql.match(/where \([^)]*\)/g) ?? [])
      expect(where).not.toContain('"requests"."project_id"');
    expect(list.sql.match(/(?<!filter \()where \(/g)).toHaveLength(2);
    // A212: both halves also count each status, inside the workspace, with no Project filter; #717: Open and In
    // progress past the cap, Due soon or overdue, and each Project's counts, grouped in the same subquery.
    expect(list.sql).toMatch(
      /\(select jsonb_build_object\('open', .*'in_progress', .*'done', .*'measuring', .*'closed', .*'due', .*'projects', .* from \(select coalesce\("requests"\."project_id"::text, 'none'\) as project, count\(\*\) filter \(where .* as open, .* as in_progress, .* as done, .* as measuring, .* as closed, .* as due from "requests" where "requests"\."org_id" = \$\d+ group by 1\) as counted\) from "requests"/,
    );
    expect(list.sql.match(/group by 1\) as counted\) from "requests"/g)).toHaveLength(2);
    // Both halves join Projects and the Requester's membership within the workspace and filter by it; each half's
    // counts filter by it too.
    expect(orgParams(list)).toHaveLength(8);
    expect(
      list.sql.match(
        /left join "member" "request_list_requester_member" on \("request_list_requester_member"\."organization_id" = \$\d+/g,
      ),
    ).toHaveLength(2);
    expect(
      list.sql.match(
        /left join "projects" on \("requests"\."project_id" = "projects"\."id" and "projects"\."org_id" = \$\d+\)/g,
      ),
    ).toHaveLength(2);
  });

  it("reads both halves of a Viewer's list by the workspace alone, with nothing to edit (#665)", async () => {
    recorded.role = "viewer";
    await RequestsWorkspace();
    const [list] = recorded.queries;
    expect(list.sql).not.toMatch(/"requests"\."created_by" = \$\d+/);
    expect(list.sql).toMatch(
      /from "requests" where "requests"\."org_id" = \$\d+ group by 1\) as counted\) from "requests"/,
    );
    expect(orgParams(list)).toHaveLength(8);
  });

  it("loads only the Request, its comments, its files and its side panel before the page draws (plan item 1.10; #635)", async () => {
    await RequestDetailWorkspace({ selectedRequestId: REQUEST_ID });
    // #635: the side panel's first read (the Request's Requester) runs beside the detail's three. The list's default
    // order, for the stepper, streams afterwards and only for a Request the reader may see (none here).
    expect(recorded.queries).toHaveLength(4);
    for (const query of recorded.queries) {
      expect(query.sql).not.toContain("union all");
      expect(query.sql).toMatch(/where .*"requests"\."id" = \$\d+.*"requests"\."org_id" = \$\d+/);
      expect(query.params).toContain(REQUEST_ID);
      expect(query.params).toContain("org_visible");
    }
    const [detail, commentRows, attachmentRows] = recorded.queries.filter((query) =>
      /"requests"\."request_type"|from "comments"|from "request_attachments"/.test(query.sql),
    );
    expect(detail.sql).toMatch(
      /left join "projects" on \("requests"\."project_id" = "projects"\."id" and "projects"\."org_id" = \$\d+\)/,
    );
    expect(detail.sql).toContain('"requests"."request_type"');
    // Plan item 2.5: the code and priority ride the same statement.
    expect(detail.sql).toContain('"requests"."request_number"');
    expect(detail.sql).toContain('"requests"."priority"');
    expect(commentRows.sql).toMatch(
      /from "comments" inner join "requests" on "comments"\."request_id" = "requests"\."id"/,
    );
    expect(attachmentRows.sql).toMatch(
      /from "request_attachments" inner join "requests" on "request_attachments"\."request_id" = "requests"\."id"/,
    );
  });

  it("reads a Viewer's detail statements by the workspace alone, comments and files included (#665)", async () => {
    recorded.role = "viewer";
    await RequestDetailWorkspace({ selectedRequestId: REQUEST_ID });
    expect(recorded.queries).toHaveLength(4);
    for (const query of recorded.queries) {
      expect(query.sql).toMatch(/where .*"requests"\."id" = \$\d+.*"requests"\."org_id" = \$\d+/);
      expect(query.sql).not.toMatch(/"requests"\."created_by" = \$\d+/);
    }
  });

  it("runs no statement for a malformed Request id", async () => {
    await RequestDetailWorkspace({ selectedRequestId: "bad-id" });
    expect(recorded.queries).toHaveLength(0);
  });
});
