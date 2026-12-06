/**
 * #391 (spec #383 "Onboarding"; stories 17, 32, 35–42): /onboarding on Better Auth. The page is opened, and its Server
 * Actions called, by real people signed up through the auth route, on a local lane_test database.
 */
import { revalidatePath } from "next/cache";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { rememberLastUsed } from "@/app/(app)/workspace-actions";
import { readFreeRequests } from "@/lib/billing-free-requests";
import {
  AuthBrowser,
  authRouteTestFile,
  fakeOutbound,
  switchOnAuthRoute,
  type Outbound,
} from "@/test/auth-route-browser";
import { createWorkspace } from "./actions";
import { sessionOf } from "./onboarding-fixtures";

vi.mock("next/cache", async (original) => ({
  ...(await original<typeof import("next/cache")>()),
  revalidatePath: vi.fn(),
}));

const { connection, domain, signedIn, createWorkspace: makeWorkspace } = authRouteTestFile("onboarding-creating.test");

let outbound: Outbound;
beforeEach(() => {
  switchOnAuthRoute();
  outbound = fakeOutbound();
  vi.mocked(revalidatePath).mockClear();
});
// A workspace made by the action has a slug the shared clean-up doesn't know.
afterAll(
  () =>
    connection`delete from organizations where owner_id in (select id from profiles where email like ${"%@" + domain})`,
);

const profileOf = async (userId: string) =>
  (await connection`select to_jsonb(p) as row from profiles p where id = ${userId}`)[0].row as Record<string, unknown>;
const membershipsOf = async (userId: string) =>
  (await connection`select organization_id from member where user_id = ${userId}`).length;

describe("creating a workspace", () => {
  it("makes the workspace, its Admin, its creator, its Free Requests and last used, and opens it", async () => {
    const { browser, userId } = await signedIn(outbound, "founder");
    expect(await browser.action(() => createWorkspace("  Acme Design "))).toEqual({ ok: true, data: { first: true } });

    const session = await sessionOf(browser);
    expect(session).toMatchObject({ userId, role: "admin" });
    const orgId = session!.orgId!;
    const [workspace] =
      await connection`select name, owner_id, logo, metadata, plan from organizations where id = ${orgId}`;
    expect(workspace).toEqual({ name: "Acme Design", owner_id: userId, logo: null, metadata: null, plan: "free" });
    expect([...(await connection`select user_id, role from member where organization_id = ${orgId}`)]).toEqual([
      { user_id: userId, role: "admin" },
    ]);
    expect((await profileOf(userId)).last_workspace_id).toBe(orgId);
    expect((await readFreeRequests({ orgId })).free).toEqual({ total: 4, used: 0, left: 4, usedElsewhere: null });

    // #213: a second one from the same company domain gets whatever is left.
    await connection`insert into requests(org_id, title, description, created_by) values (${orgId}, 'Work', 'A Request.', ${userId})`;
    const colleague = await signedIn(outbound, "colleague");
    await colleague.browser.action(() => createWorkspace("Acme Labs"));
    const second = (await sessionOf(colleague.browser))!.orgId!;
    expect((await readFreeRequests({ orgId: second })).free).toEqual({
      total: 4,
      used: 0,
      left: 3,
      usedElsewhere: { kind: "company_domain", domain, used: 1 },
    });
  });

  // Each write Lane makes after Better Auth's, refused by the database while the test runs.
  it.each([
    ["its creator", "update of owner_id on organizations"],
    ["its Free Requests", "insert on free_request_allowances"],
    ["last used", "update of last_workspace_id on profiles"],
  ])("takes the workspace away again when %s couldn't be saved, and only that one", async (_what, write) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { browser, userId } = await signedIn(outbound, "interrupted");
    const first = await makeWorkspace(browser);
    await browser.action(() => rememberLastUsed());
    await connection.unsafe(
      `create or replace function lane_test_refuse() returns trigger language plpgsql as $$ begin raise exception 'refused by the test'; end $$`,
    );
    await connection.unsafe(
      `create trigger lane_test_refuse before ${write} for each row execute function lane_test_refuse()`,
    );
    try {
      expect(await browser.action(() => createWorkspace("Half made"))).toEqual({ ok: false });
    } finally {
      await connection.unsafe(`drop trigger lane_test_refuse on ${write.split(" on ")[1]}`);
      await connection.unsafe(`drop function lane_test_refuse()`);
    }
    expect(await connection`select 1 from organizations where name = 'Half made'`).toHaveLength(0);
    expect([...(await connection`select organization_id from member where user_id = ${userId}`)]).toEqual([
      { organization_id: first },
    ]);
    expect(await sessionOf(browser)).toEqual({ userId, orgId: first, role: "admin" });

    // A second try makes a whole one.
    expect(await browser.action(() => createWorkspace("Half made"))).toEqual({ ok: true, data: { first: false } });
    const [made] =
      await connection`select o.owner_id, b.allowance_key from organizations o join workspace_billing b on b.org_id = o.id where o.name = 'Half made' and o.owner_id = ${userId}`;
    expect(made).toEqual({ owner_id: userId, allowance_key: domain });
    await connection`delete from organizations where name = 'Half made' and owner_id = ${userId}`;
  });

  it("lets two workspaces have the same name", async () => {
    const [first, second] = [await signedIn(outbound, "same"), await signedIn(outbound, "same")];
    for (const { browser } of [first, second, first])
      expect(await browser.action(() => createWorkspace("Same name"))).toMatchObject({ ok: true });
    const slugs =
      await connection`select slug from organizations where name = 'Same name' and owner_id in (${first.userId}, ${second.userId})`;
    expect(new Set(slugs.map(({ slug }) => slug)).size).toBe(3);
  });

  it("takes the creator from the session, whatever the caller sends", async () => {
    const other = await signedIn(outbound, "other");
    const { browser, userId } = await signedIn(outbound, "forger");
    const forged = createWorkspace as (...sent: unknown[]) => ReturnType<typeof createWorkspace>;
    expect(
      await browser.action(() =>
        forged("Forged", { userId: other.userId, ownerUserId: other.userId, orgId: "org_test_a" }),
      ),
    ).toMatchObject({ ok: true });
    const orgId = (await sessionOf(browser))!.orgId!;
    expect((await connection`select owner_id from organizations where id = ${orgId}`)[0].owner_id).toBe(userId);
    expect([...(await connection`select user_id from member where organization_id = ${orgId}`)]).toEqual([
      { user_id: userId },
    ]);
    expect(await membershipsOf(other.userId)).toBe(0);
  });

  it.each([
    ["an empty name", ""],
    ["a blank name", "   "],
    ["no name", undefined],
    ["an object", { name: "Acme", userId: "someone" }],
  ])("refuses %s and makes nothing", async (_what, name) => {
    const { browser, userId } = await signedIn(outbound, "nameless");
    expect(await browser.action(() => createWorkspace(name as string))).toEqual({ ok: false });
    expect(await membershipsOf(userId)).toBe(0);
  });

  it("refuses a name of several lines or over 100 characters, and makes nothing", async () => {
    const { browser, userId } = await signedIn(outbound, "misnamer");
    expect(await browser.action(() => createWorkspace("Acme\nYour account is locked"))).toEqual({
      ok: false,
      code: "NAME_NOT_PLAIN",
    });
    expect(await browser.action(() => createWorkspace("n".repeat(101)))).toEqual({ ok: false, code: "NAME_TOO_LONG" });
    expect(await membershipsOf(userId)).toBe(0);
  });

  it("refuses someone signed out", async () => {
    expect(await new AuthBrowser().action(() => createWorkspace("Nobody’s"))).toEqual({
      ok: false,
      code: "UNAUTHORIZED",
    });
    expect(await connection`select 1 from organizations where name = 'Nobody’s'`).toHaveLength(0);
  });
});
