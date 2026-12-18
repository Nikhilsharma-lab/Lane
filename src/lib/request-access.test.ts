import { addMembers } from "@/test/member-fixtures";
import { requireTestDatabase } from "@/test/test-database";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { MemberAuth } from "./auth-guard";
import type { Session } from "./session";
import { canChange, canSee } from "./request-access-rules";

/**
 * The access rules through every surface that reads or changes a Request:
 * everyone in the workspace sees every Request, a member changes their own,
 * an admin changes any, a Viewer changes none, and another workspace sees
 * nothing. Each surface reaches the rule through request-access.ts.
 */

const session = vi.hoisted(() => ({ current: null as Session | null }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("./session", () => ({ readSession: async () => session.current }));
vi.mock("@/lib/supabase/admin", () => ({
  createServiceClient: () => ({
    storage: {
      from: () => ({
        createSignedUrl: async () => ({ data: { signedUrl: "https://files.test/signed" }, error: null }),
        remove: async () => ({ error: null }),
      }),
    },
  }),
}));

const ORG = "org_request_access",
  OTHER = "org_request_access_other";
const MEMBER = "user_access_member",
  ADMIN = "user_access_admin",
  OUTSIDER = "user_access_outsider",
  VIEWER = "user_access_viewer";
const ROLES = {
  [MEMBER]: "member",
  [ADMIN]: "admin",
  [OUTSIDER]: "member",
  [VIEWER]: "viewer",
} as const;
let sql: ReturnType<typeof postgres>;
let adminRequest: string, memberRequest: string, viewerRequest: string, memberFile: string;

const as = (userId: keyof typeof ROLES) => {
  session.current = { userId, orgId: userId === OUTSIDER ? OTHER : ORG, role: ROLES[userId] };
};
const authOf = (userId: keyof typeof ROLES): MemberAuth => ({
  userId,
  orgId: userId === OUTSIDER ? OTHER : ORG,
  role: ROLES[userId],
});
const actions = () => import("@/app/(app)/requests/[id]/actions");
const ids = (rows: { id: string }[]) => rows.map((row) => row.id).sort();

beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL!);
  requireTestDatabase(process.env.DATABASE_URL);
  sql = postgres(url.toString(), { max: 2 });
  await sql`insert into organizations(id,name,slug) values (${ORG},'Access','request-access'),(${OTHER},'Other access','request-access-other')`;
  for (const id of Object.keys(ROLES))
    await sql`insert into profiles(id,full_name,email) values (${id},${id},${id + "@access.test"})`;
  await addMembers(ORG, { [MEMBER]: "member", [ADMIN]: "admin" });
});
beforeEach(async () => {
  await sql`delete from requests where org_id = ${ORG}`;
  adminRequest = randomUUID();
  memberRequest = randomUUID();
  viewerRequest = randomUUID();
  memberFile = randomUUID();
  await sql`insert into requests(id,org_id,title,description,created_by) values
    (${adminRequest},${ORG},'Admin Request','Searchable access fixture',${ADMIN}),
    (${memberRequest},${ORG},'Member Request','Searchable access fixture',${MEMBER}),
    (${viewerRequest},${ORG},'Filed before becoming a Viewer','Searchable access fixture',${VIEWER})`;
  await sql`insert into request_attachments(id,org_id,request_id,uploaded_by,storage_path,file_name,mime_type,size_bytes,uploaded_at)
    values (${memberFile},${ORG},${memberRequest},${MEMBER},${`${ORG}/${memberRequest}/${memberFile}/notes.pdf`},'notes.pdf','application/pdf',10,now())`;
});
afterAll(async () => {
  await sql`delete from organizations where id in (${ORG},${OTHER})`;
  await sql`delete from profiles where id in ${sql(Object.keys(ROLES))}`;
  await sql.end();
});

describe("seeing a Request", () => {
  it("lists, finds and opens every Request in the workspace for a member and an admin, and none for another workspace", async () => {
    const { loadRequestList, loadRequestDetail } = await import("./data/requests");
    const { loadWorkspaceSearch } = await import("./data/search");
    for (const user of [MEMBER, ADMIN] as const) {
      expect(ids((await loadRequestList(authOf(user))).rows)).toEqual(
        [adminRequest, memberRequest, viewerRequest].sort(),
      );
      expect(await loadRequestDetail(authOf(user), adminRequest)).not.toBeNull();
      expect(
        ids(
          (await loadWorkspaceSearch(authOf(user), { query: "access fixture", requestsPage: 0, projectsPage: 0 }))
            .requests.items,
        ),
      ).toEqual([adminRequest, memberRequest, viewerRequest].sort());
    }
    expect((await loadRequestList(authOf(OUTSIDER))).rows).toEqual([]);
    expect(await loadRequestDetail(authOf(OUTSIDER), memberRequest)).toBeNull();
  });
  it("lists, finds and downloads everything in the workspace for a Viewer (#210)", async () => {
    const { loadRequestList, loadRequestDetail } = await import("./data/requests");
    const { loadWorkspaceSearch } = await import("./data/search");
    const viewer = authOf(VIEWER);
    expect(ids((await loadRequestList(viewer)).rows)).toEqual([adminRequest, memberRequest, viewerRequest].sort());
    expect(await loadRequestDetail(viewer, adminRequest)).not.toBeNull();
    expect(
      ids(
        (await loadWorkspaceSearch(viewer, { query: "access fixture", requestsPage: 0, projectsPage: 0 })).requests
          .items,
      ),
    ).toEqual([adminRequest, memberRequest, viewerRequest].sort());
    as(VIEWER);
    expect(await (await actions()).getAttachmentDownloadUrl(memberFile, { orgId: ORG })).toEqual({
      success: true,
      url: "https://files.test/signed",
    });
  });
  it("lets anyone in the workspace comment on and download from any Request, and nobody outside it", async () => {
    const api = await actions();
    const comment = (id: string, orgId = ORG) => {
      const form = new FormData();
      form.set("body", "A comment");
      return api.addComment(id, form, { orgId });
    };
    for (const user of [MEMBER, VIEWER] as const) {
      as(user);
      expect(await comment(adminRequest)).toMatchObject({ success: true });
      expect(await api.getAttachmentDownloadUrl(memberFile, { orgId: ORG })).toEqual({
        success: true,
        url: "https://files.test/signed",
      });
    }
    as(OUTSIDER);
    expect(await comment(memberRequest, OTHER)).toEqual({ error: "Not found" });
    expect(await api.getAttachmentDownloadUrl(memberFile, { orgId: OTHER })).toEqual({ error: "File not found" });
  });
  it("reads reviews, release, outcome and the combined journey for anyone in the workspace", async () => {
    const { readReviews } = await import("@/app/(app)/requests/[id]/reviewer-actions");
    const { readRequestRelease } = await import("@/app/(app)/requests/[id]/release-actions");
    const { readRequestOutcome } = await import("@/app/(app)/requests/[id]/outcome-actions");
    const { readRequestJourney } = await import("@/app/(app)/requests/[id]/journey-actions");
    for (const user of [MEMBER, VIEWER] as const) {
      as(user);
      for (const read of [readReviews, readRequestRelease, readRequestOutcome, readRequestJourney])
        expect(await read(adminRequest, { orgId: ORG })).not.toHaveProperty("error");
    }
    as(OUTSIDER);
    expect(await readRequestJourney(memberRequest, { orgId: OTHER })).toHaveProperty("error");
    expect(await readRequestJourney(memberRequest, { orgId: ORG })).toHaveProperty("error");
  });
});

describe("changing a Request", () => {
  it("lets its creator and an admin set priority, and nobody else", async () => {
    const api = await actions();
    as(MEMBER);
    expect(await api.setRequestPriority(memberRequest, "high", { orgId: ORG })).toMatchObject({ success: true });
    expect(await api.setRequestPriority(adminRequest, "high", { orgId: ORG })).toHaveProperty("error");
    as(VIEWER);
    expect(await api.setRequestPriority(viewerRequest, "low", { orgId: ORG })).toHaveProperty("error");
    as(ADMIN);
    expect(await api.setRequestPriority(memberRequest, "urgent", { orgId: ORG })).toMatchObject({
      success: true,
      priority: "urgent",
    });
  });
  it("lets its creator or an admin delete it, and nobody outside the workspace learns it exists", async () => {
    const api = await actions();
    as(OUTSIDER);
    expect(await api.deleteRequest(memberRequest, { orgId: OTHER })).toEqual({ error: "Not found" });
    as(MEMBER);
    expect(await api.deleteRequest(adminRequest, { orgId: ORG })).toEqual({
      error: "Only the Requester or a workspace admin can delete this Request.",
    });
    as(ADMIN);
    expect(await api.deleteRequest(memberRequest, { orgId: ORG })).toEqual({ success: true });
  });
  it("offers edits in the list exactly where the save allows them", async () => {
    const { loadRequestList } = await import("./data/requests");
    const editable = async (user: keyof typeof ROLES) =>
      (await loadRequestList(authOf(user))).rows
        .filter((row) => row.canEdit)
        .map((row) => row.id)
        .sort();
    expect(await editable(MEMBER)).toEqual([memberRequest]);
    expect(await editable(ADMIN)).toEqual([adminRequest, memberRequest, viewerRequest].sort());
    // A Member made a Viewer keeps their Requests on the list, but can no longer edit them.
    expect(await editable(VIEWER)).toEqual([]);
  });
  it("keeps pickup and Mark Done for members and admins", async () => {
    const api = await actions();
    as(VIEWER);
    expect(await api.pickUpRequest(viewerRequest, { orgId: ORG })).toHaveProperty("error");
    expect(await api.markDone(viewerRequest, { orgId: ORG })).toHaveProperty("error");
    as(MEMBER);
    expect(await api.pickUpRequest(adminRequest, { orgId: ORG })).toMatchObject({ success: true });
  });
});

describe("a signed-out caller", () => {
  it("is told the session ended instead of a missing Request, so the browser renews it and retries", async () => {
    const api = await actions();
    const { SESSION_ENDED } = await import("./auth-guard");
    session.current = null;
    const form = new FormData();
    form.set("body", "A comment");
    expect(await api.addComment(memberRequest, form, { orgId: ORG })).toEqual({
      error: SESSION_ENDED,
      sessionExpired: true,
    });
    expect(await api.pickUpRequest(memberRequest, { orgId: ORG })).toEqual({
      error: SESSION_ENDED,
      sessionExpired: true,
    });
    expect(await api.deleteRequest(memberRequest, { orgId: ORG })).toEqual({
      error: SESSION_ENDED,
      sessionExpired: true,
    });
  });
});

describe("the rules on a loaded row", () => {
  it("match the query rules", () => {
    const own = { createdBy: MEMBER },
      other = { createdBy: ADMIN };
    expect(([MEMBER, ADMIN, VIEWER] as const).map((userId) => canSee({ userId, role: ROLES[userId] }, other))).toEqual([
      true,
      true,
      true,
    ]);
    expect([
      canChange({ userId: MEMBER, role: "member" }, own),
      canChange({ userId: MEMBER, role: "member" }, other),
      canChange({ userId: ADMIN, role: "admin" }, own),
      canChange({ userId: VIEWER, role: "viewer" }, { createdBy: VIEWER }),
    ]).toEqual([true, false, true, false]);
    // The Requester changes it: whoever an Admin handed it over to, else whoever filed it.
    const handedOver = {
      createdBy: ADMIN,
      releaseState: { version: 1 as const, ownerId: MEMBER, release: null, history: [] },
    };
    expect([
      canChange({ userId: MEMBER, role: "member" }, handedOver),
      canChange({ userId: OUTSIDER, role: "member" }, { ...handedOver, createdBy: OUTSIDER }),
    ]).toEqual([true, false]);
  });
});

describe("every read and change", () => {
  it("states the rules only through request-access, never inline", async () => {
    const { readdirSync, readFileSync, statSync } = await import("node:fs");
    const { join, relative } = await import("node:path");
    const root = join(process.cwd(), "src");
    const files = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        return statSync(path).isDirectory()
          ? files(path)
          : /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)
            ? [path]
            : [];
      });
    const inline = [
      /role === ["']admin["'] \? undefined : eq\(\w+\.createdBy/,
      /\$\{requests\.createdBy\} = \$\{auth\.userId\}/,
      /createdBy === auth\.userId|createdBy !== auth\.userId/,
    ];
    const found = files(root)
      .filter((path) => !/request-access(-rules)?\.ts$/.test(path))
      .flatMap((path) =>
        readFileSync(path, "utf8")
          .split("\n")
          .flatMap((line, index) =>
            inline.some((rule) => rule.test(line)) ? [`${relative(root, path)}:${index + 1}`] : [],
          ),
      );
    expect(found).toEqual([]);
  });
});
