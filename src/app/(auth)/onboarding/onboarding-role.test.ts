/**
 * #391 (spec #383 "Onboarding"; stories 17, 32, 35–42): /onboarding on Better Auth. The page is opened, and its Server
 * Actions called, by real people signed up through the auth route, on a local lane_test database.
 */
import { readdirSync, readFileSync } from "node:fs";
import { revalidatePath } from "next/cache";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { rememberLastUsed } from "@/app/(app)/workspace-actions";
import { addressAfterArriving } from "@/lib/onboarding-address";
import {
  AuthBrowser,
  authRouteTestFile,
  doorData,
  doorInvite,
  doorLeave,
  doorRemove,
  fakeOutbound,
  switchOnAuthRoute,
  type Outbound,
} from "@/test/auth-route-browser";
import { createWorkspace, saveOnboardingRole } from "./actions";
import { open, props, sessionOf, type Query } from "./onboarding-fixtures";
import { generateMetadata } from "./page";

vi.mock("next/cache", async (original) => ({
  ...(await original<typeof import("next/cache")>()),
  revalidatePath: vi.fn(),
}));

const {
  connection,
  domain,
  signedIn,
  createWorkspace: makeWorkspace,
  join,
} = authRouteTestFile("onboarding-role.test");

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

type Person = Awaited<ReturnType<typeof signedIn>>;
const ROLE_STEP: Query = { step: "role" };

const titleOf = (browser: AuthBrowser, query: Query = {}) =>
  browser.action(async () => (await generateMetadata(props(query))).title);

const profileOf = async (userId: string) =>
  (await connection`select to_jsonb(p) as row from profiles p where id = ${userId}`)[0].row as Record<string, unknown>;
const hasUnknownRole = (userId: string) => connection`update member set role = 'owner' where user_id = ${userId}`;

/** Invites the address to a new Admin's workspace of that name. */
async function invite(to: string, name: string, role = "member") {
  const admin = await signedIn(outbound, "admin");
  const workspaceId = await makeWorkspace(admin.browser);
  await connection`update organizations set name = ${name} where id = ${workspaceId}`;
  const { id } = doorData(await doorInvite(admin.browser, { email: to, role }));
  return { admin, id };
}

/** Someone whose only workspace, "Wren's studio", was their last-used one, and who is out of it. */
async function outOfTheirOnlyWorkspace(how: "leave" | "removed") {
  const admin = await signedIn(outbound, "keeper");
  const organizationId = await makeWorkspace(admin.browser);
  const person = await join(outbound, admin.browser, "member", how);
  await person.browser.action(() => rememberLastUsed());
  const answer =
    how === "leave"
      ? await doorLeave(person.browser, organizationId)
      : await doorRemove(admin.browser, { organizationId, memberIdOrEmail: person.memberId });
  expect(answer.ok).toBe(true);
  return person;
}

describe("after a create or a join", () => {
  const created = async ({ browser }: Person) =>
    addressAfterArriving(await browser.action(() => createWorkspace("Acme Labs")));
  const joined = async ({ browser, person }: Person) => {
    const { id } = await invite(person.email, "Acme Design");
    expect((await browser.post("/organization/accept-invitation", { invitationId: id })).status).toBe(200);
    return addressAfterArriving(await browser.action(() => rememberLastUsed()));
  };
  const WAYS: [string, (person: Person) => Promise<string>][] = [
    ["create", created],
    ["join", joined],
  ];

  it.each(WAYS)("a first %s leads to the role step, and a second goes to /", async (_how, arrive) => {
    const person = await signedIn(outbound, "arriving");
    expect(await arrive(person)).toBe("/onboarding?step=role");
    expect((await open(person.browser, ROLE_STEP)).text).toContain("Choose your role");
    expect(await arrive(person)).toBe("/");
  });

  it.each(WAYS)("a %s by someone who had left their only workspace goes to /", async (_how, arrive) => {
    expect(await arrive(await outOfTheirOnlyWorkspace("leave"))).toBe("/");
  });

  it("goes to / when the workspace couldn't be remembered", () => {
    expect(addressAfterArriving({ ok: false, code: "UNAUTHORIZED" })).toBe("/");
  });
});

describe("the role step's address", () => {
  it("opens the role step in a workspace, and goes to / without the marker", async () => {
    const { browser } = await signedIn(outbound, "in-one");
    await makeWorkspace(browser);
    expect((await open(browser, ROLE_STEP)).text).toContain("Choose your role");
    expect(await titleOf(browser, ROLE_STEP)).toBe("Choose your role");
    for (const query of [{}, { step: "other" }, { step: ["other", "role"] }])
      expect(await open(browser, query)).toEqual({ sentTo: "/" });
  });

  it("opens the workspace step in none, with its own tab title", async () => {
    const { browser } = await signedIn(outbound, "in-none");
    for (const query of [ROLE_STEP, {}]) {
      expect((await open(browser, query)).text).toContain("Create your workspace");
      expect(await titleOf(browser, query)).toBe("Create or join a workspace");
    }
  });

  it("opens the workspace step for someone whose role Lane doesn't know, so nothing loops", async () => {
    const { browser, userId } = await signedIn(outbound, "unknown-role");
    await makeWorkspace(browser);
    await hasUnknownRole(userId);
    for (const query of [ROLE_STEP, {}]) {
      const { text } = await open(browser, query);
      expect(text).toContain("Create your workspace");
      expect(text).not.toContain("no longer in");
    }
  });

  it("sends someone signed out to sign in, and back to it", async () => {
    expect(await open(new AuthBrowser(), ROLE_STEP)).toEqual({
      sentTo: `/login?redirect_url=${encodeURIComponent("/onboarding?step=role")}`,
    });
    expect(await open(new AuthBrowser())).toEqual({ sentTo: "/login?redirect_url=%2Fonboarding" });
  });
});

describe("saving the role", () => {
  it("changes the profile's role and its updated time, nothing else, and answers with /", async () => {
    const { browser, userId } = await signedIn(outbound, "chooser");
    await browser.action(() => createWorkspace("Acme Design"));
    await connection`update profiles set updated_at = now() - interval '1 day' where id = ${userId}`;
    const before = await profileOf(userId);
    expect(before.role).toBe("designer");

    // Plan item 2.2: the saved role answers with / itself. The revalidation clears the client's cached redirect from
    // / back to /onboarding (staleTimes.dynamic is 30 s), and the redirect carries a fresh render of /.
    await expect(browser.action(() => saveOnboardingRole({ role: "pm" }))).rejects.toMatchObject({
      digest: expect.stringMatching(/^NEXT_REDIRECT;replace;\/;/),
    });
    expect(revalidatePath).toHaveBeenCalledWith("/");

    const after = await profileOf(userId);
    expect(after).toEqual({ ...before, role: "pm", updated_at: after.updated_at });
    expect(Date.parse(String(after.updated_at))).toBeGreaterThan(Date.parse(String(before.updated_at)));
    // ADR 0006: the label grants nothing.
    expect(await sessionOf(browser)).toMatchObject({ userId, role: "admin" });
  });

  const NEEDS_WORKSPACE = { error: "Create or join a workspace before choosing your role.", needsWorkspace: true };

  it("refuses someone with no workspace, or a role Lane doesn't know, and changes nothing", async () => {
    const { browser, userId } = await signedIn(outbound, "refused");
    const before = await profileOf(userId);
    expect(await browser.action(() => saveOnboardingRole({ role: "pm" }))).toEqual(NEEDS_WORKSPACE);
    await makeWorkspace(browser);
    await hasUnknownRole(userId);
    expect(await browser.action(() => saveOnboardingRole({ role: "pm" }))).toEqual(NEEDS_WORKSPACE);
    expect(await profileOf(userId)).toEqual(before);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("refuses someone signed out", async () => {
    expect(await new AuthBrowser().action(() => saveOnboardingRole({ role: "pm" }))).toEqual({
      error: "Sign in to continue.",
      sessionExpired: true,
    });
  });
});

it("has onboarding files and workspace reads that import nothing of Clerk's", () => {
  const onboarding = readdirSync("src/app/(auth)/onboarding")
    .filter((name) => !name.endsWith(".test.ts"))
    .map((name) => `src/app/(auth)/onboarding/${name}`);
  const reads = [
    "src/lib/ensure-workspace.ts",
    "src/lib/data/shell.ts",
    "src/lib/data/workspaces.ts",
    "src/lib/data/workspace-frame.ts",
    "src/lib/data/invitations.ts",
  ];
  for (const file of [...onboarding, ...reads, "src/components/auth/better-auth/onboarding-view.tsx"])
    expect(readFileSync(file, "utf8"), file).not.toMatch(/["']@clerk\/|onboarding-sign-out/);
});
