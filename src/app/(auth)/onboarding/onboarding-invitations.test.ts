/**
 * #391 (spec #383 "Onboarding"; stories 17, 32, 35–42): /onboarding on Better Auth. The page is opened, and its Server
 * Actions called, by real people signed up through the auth route, on a local lane_test database.
 */
import { revalidatePath } from "next/cache";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { rememberLastUsed } from "@/app/(app)/workspace-actions";
import { queryCounter } from "@/db";
import { loadInvitationsFor } from "@/lib/data/invitations";
import {
  AuthBrowser,
  authRouteTestFile,
  doorCancel,
  doorData,
  doorInvite,
  doorLeave,
  doorOpen,
  doorRemove,
  fakeOutbound,
  switchOnAuthRoute,
  type Outbound,
} from "@/test/auth-route-browser";
import { open } from "./onboarding-fixtures";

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
} = authRouteTestFile("onboarding-invitations.test");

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

describe("a person's pending invitations", () => {
  it("are listed with their workspace, inviter and role, for their email whatever its case", async () => {
    const { browser, person } = await signedIn(outbound, "invited");
    const first = await invite(person.email, "Acme Design");
    await invite(person.email, "Northwind", "viewer");
    await connection`update invitation set email = ${person.email.toUpperCase()} where id = ${first.id}`;

    const { text } = await open(browser);
    expect(text).toContain(`Join your team You’ve been invited to these workspaces as ${person.email}.`);
    expect(text).toContain("Acme Design Wren admin invited you as a Member");
    expect(text).toContain("Northwind Wren admin invited you as a Viewer");
    expect(text).toContain("Or start a workspace of your own.");
    expect(text).not.toContain("Expecting an invitation?");
  });

  it("leave out another person's, an expired, a cancelled, a declined and an accepted one, and a role that isn't Lane's", async () => {
    const { browser, person } = await signedIn(outbound, "uninvited");
    await invite(`someone-else@${domain}`, "Another person’s");
    const expired = await invite(person.email, "Expired");
    await connection`update invitation set expires_at = now() - interval '1 minute' where id = ${expired.id}`;
    const cancelled = await invite(person.email, "Cancelled");
    doorData(await doorCancel(cancelled.admin.browser, cancelled.id));
    const declined = await invite(person.email, "Declined");
    expect((await browser.post("/organization/reject-invitation", { invitationId: declined.id })).status).toBe(200);
    const accepted = await invite(person.email, "Accepted");
    await connection`update invitation set status = 'accepted' where id = ${accepted.id}`;
    for (const role of ["owner", "admin,member", null]) {
      const unknown = await invite(person.email, "Unknown role");
      await connection`update invitation set role = ${role} where id = ${unknown.id}`;
    }

    const { text } = await open(browser);
    expect(text).toContain("Create your workspace");
    expect(text).toContain(`Expecting an invitation? Ask an Admin to invite ${person.email}. It shows up here.`);
    for (const name of ["Another", "Expired", "Cancelled", "Declined", "Accepted", "Unknown"])
      expect(text).not.toContain(name);
  });

  it("aren't listed for an email that isn't verified", async () => {
    const { browser, person, userId } = await signedIn(outbound, "unverified");
    await invite(person.email, "Acme Design");
    await connection`update profiles set email_verified = false where id = ${userId}`;
    const { text } = await open(browser);
    expect(text).toContain(`Ask an Admin to invite ${person.email}.`);
    expect(text).not.toContain("Acme Design");
  });

  it("are read in one query", async () => {
    const { userId, person } = await signedIn(outbound, "counted");
    await invite(person.email, "Acme Design");
    await invite(person.email, "Northwind");
    const { result, statements } = await queryCounter.measure(() => loadInvitationsFor(userId));
    expect(result.invitations).toHaveLength(2);
    expect(statements).toBe(1);
  });
});

describe("a person with no workspace left", () => {
  it("is told which workspace they're no longer in after a removal, in the session that was in it", async () => {
    const admin = await signedIn(outbound, "remover");
    const organizationId = await makeWorkspace(admin.browser);
    const { browser, userId, memberId } = await join(outbound, admin.browser, "member", "removed");
    doorData(await doorRemove(admin.browser, { organizationId, memberIdOrEmail: memberId }));
    expect((await profileOf(userId)).last_workspace_id).toBeNull();
    expect((await open(browser)).text).toContain(
      "You’re no longer in Wren's studio Your Requests and comments stay in that workspace.",
    );
  });

  it("is told on a new session too, from their last-used workspace, above their invitations", async () => {
    const { person } = await outOfTheirOnlyWorkspace("removed");
    await invite(person.email, "Acme Design");
    const again = new AuthBrowser();
    expect((await again.post("/sign-in/email", { email: person.email, password: person.password })).status).toBe(200);

    const { text } = await open(again);
    expect(text).toContain("You’re no longer in Wren's studio");
    expect(text).toContain("Join your team");
  });

  // Leaving and being removed write nothing Lane can tell apart (#383), so the notice never says who did it.
  it("is never told an Admin removed them, because they may have left", async () => {
    const { browser } = await outOfTheirOnlyWorkspace("leave");
    const { text } = await open(browser);
    expect(text).toContain("You’re no longer in Wren's studio");
    expect(text).not.toMatch(/removed/i);
  });

  it("is told nothing when they never had one", async () => {
    const { browser } = await signedIn(outbound, "new");
    const { text } = await open(browser);
    expect(text).toContain("Create your workspace");
    expect(text).not.toContain("no longer in");
  });

  it("goes to / instead while another workspace is left", async () => {
    const admin = await signedIn(outbound, "remover");
    const organizationId = await makeWorkspace(admin.browser);
    const { browser, memberId } = await join(outbound, admin.browser, "member", "still-in-one");
    await makeWorkspace(browser);
    doorData(await doorOpen(browser, organizationId));
    doorData(await doorRemove(admin.browser, { organizationId, memberIdOrEmail: memberId }));
    expect(await open(browser)).toEqual({ sentTo: "/" });
  });
});
