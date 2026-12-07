/**
 * #373 (spec #369): workspaces, Lane's four roles and invitations on Better Auth's organization plugin, with no Owner.
 * A browser's own calls go to `/api/auth/[...all]` as it sends them; the ones it can't make there (auth-routes.test.ts)
 * go through Lane's server door, as Lane's Server Actions make them. On a local lane_test database, with only outbound
 * HTTP faked.
 */
import { beforeEach, describe, expect, it } from "vitest";
import {
  AuthBrowser,
  authRouteTestFile,
  codesMet,
  doorChangeRole,
  doorData,
  doorLeave,
  doorRemove,
  doorUpdate,
  fakeOutbound,
  switchOnAuthRoute,
  type Outbound,
} from "@/test/auth-route-browser";
import { authErrorCopy } from "@/lib/auth-error-copy";
import { invite } from "./auth-workspaces-fixtures";

const { connection, person, signedIn, createWorkspace, join } = authRouteTestFile("auth-workspaces-roles.test");

/** Every error code these tests met, so the last test can check each one has Lane's words. */
const codes = codesMet();
const doorCodeOf = codes.doorCodeOf;

let outbound: Outbound;

/** A signed-in Admin with a new workspace, active in their browser. */
async function adminWithWorkspace(label: string) {
  const admin = await signedIn(outbound, label);
  const workspaceId = await createWorkspace(admin.browser);
  const memberId = (await connection`select id from member where organization_id = ${workspaceId}`)[0].id as string;
  return { ...admin, workspaceId, memberId };
}

const changeRole = (browser: AuthBrowser, memberId: string, role: unknown) =>
  doorChangeRole(browser, { memberId, role });
const remove = (browser: AuthBrowser, memberId: string) => doorRemove(browser, { memberIdOrEmail: memberId });
const ownRole = (browser: AuthBrowser) =>
  browser.door((api, asCaller) => api.getActiveMemberRole({ ...asCaller, query: {} }));

const workspaceRow = async (id: string) =>
  (await connection`select name, logo, metadata from organizations where id = ${id}`)[0];
const memberRows = async (workspaceId: string) =>
  (
    await connection`select p.email, m.role from member m join profiles p on p.id = m.user_id where m.organization_id = ${workspaceId} order by p.email`
  ).map((row) => ({ ...row }));

describe("workspaces on Better Auth", () => {
  beforeEach(() => {
    switchOnAuthRoute();
    outbound = fakeOutbound();
  });

  describe("one Admin always", () => {
    it("refuses the only Admin leaving, demoting themselves and being removed", async () => {
      const admin = await adminWithWorkspace("only-admin");
      const member = await join(outbound, admin.browser, "member");

      const left = await doorLeave(admin.browser, admin.workspaceId);
      expect(doorCodeOf(left)).toBe("YOU_CANNOT_LEAVE_THE_ORGANIZATION_AS_THE_ONLY_OWNER");
      const demoted = await changeRole(admin.browser, admin.memberId, "member");
      expect(doorCodeOf(demoted)).toBe("YOU_CANNOT_LEAVE_THE_ORGANIZATION_WITHOUT_AN_OWNER");
      const removedSelf = await remove(admin.browser, admin.memberId);
      expect(doorCodeOf(removedSelf)).toBe("YOU_CANNOT_LEAVE_THE_ORGANIZATION_AS_THE_ONLY_OWNER");
      // A Member can't remove anyone, so that's what they're told, not that the Admin is the only one.
      const removedByMember = await remove(member.browser, admin.memberId);
      expect(doorCodeOf(removedByMember)).toBe("YOU_ARE_NOT_ALLOWED_TO_DELETE_THIS_MEMBER");

      expect(await memberRows(admin.workspaceId)).toContainEqual({ email: admin.person.email, role: "admin" });
      for (const answer of [left, demoted, removedSelf])
        expect(authErrorCopy(doorCodeOf(answer))).toBe(
          "You’re the only Admin. Make someone else an Admin before you leave.",
        );
    });

    it("tells a Member, a Guest and a Viewer they can't remove an Admin, though the workspace has two", async () => {
      const admin = await adminWithWorkspace("removable-admin");
      await join(outbound, admin.browser, "admin", "other-admin");
      for (const role of ["member", "guest", "viewer"]) {
        const { browser } = await join(outbound, admin.browser, role);
        const answer = await remove(browser, admin.memberId);
        expect([role, doorCodeOf(answer)]).toEqual([role, "YOU_ARE_NOT_ALLOWED_TO_DELETE_THIS_MEMBER"]);
        expect(authErrorCopy(doorCodeOf(answer))).toBe(
          "Only an Admin can remove someone. Ask an Admin of this workspace to remove them.",
        );
      }
      expect(await memberRows(admin.workspaceId)).toContainEqual({ email: admin.person.email, role: "admin" });
    });

    it("treats every Admin the same: a second Admin can demote the first", async () => {
      const first = await adminWithWorkspace("first-admin");
      const second = await join(outbound, first.browser, "admin", "second-admin");
      doorData(await changeRole(second.browser, first.memberId, "member"));
      expect(await memberRows(first.workspaceId)).toEqual(
        [
          { email: first.person.email, role: "member" },
          { email: second.person.email, role: "admin" },
        ].sort((a, b) => a.email.localeCompare(b.email)),
      );
    });
  });

  describe("Lane's four roles, and nothing else", () => {
    const NOT_LANE_ROLES: [string, unknown][] = [
      ["owner", "owner"],
      ["a comma list", "admin,member"],
      ["an empty role", ""],
      ["an unknown name", "superuser"],
      ["more than one role", ["admin", "member"]],
    ];

    it("refuses an invitation as anything but a Lane role with ROLE_NOT_IN_LANE, and writes no invitation", async () => {
      const admin = await adminWithWorkspace("invite-roles");
      for (const [label, role] of NOT_LANE_ROLES) {
        const answer = await invite(admin.browser, person("not-lane").email, role);
        expect([label, doorCodeOf(answer)]).toEqual([label, "ROLE_NOT_IN_LANE"]);
      }
      expect(
        (await connection`select count(*)::int as n from invitation where organization_id = ${admin.workspaceId}`)[0].n,
      ).toBe(0);
      expect(outbound.emails().filter((email) => email.subject.includes("invited"))).toEqual([]);
    });

    it("accepts an invitation as each of admin, member, guest and viewer", async () => {
      const admin = await adminWithWorkspace("invite-lane-roles");
      for (const role of ["admin", "member", "guest", "viewer"]) {
        const answer = await invite(admin.browser, person(`as-${role}`).email, role);
        expect(doorData(answer).role).toBe(role);
      }
    });

    it("refuses a role change to anything but a Lane role with ROLE_NOT_IN_LANE, and accepts each Lane role", async () => {
      const admin = await adminWithWorkspace("change-roles");
      const target = await join(outbound, admin.browser, "member", "role-target");
      for (const [label, role] of NOT_LANE_ROLES) {
        const answer = await changeRole(admin.browser, target.memberId, role);
        expect([label, doorCodeOf(answer)]).toEqual([label, "ROLE_NOT_IN_LANE"]);
      }
      expect(await memberRows(admin.workspaceId)).toContainEqual({ email: target.person.email, role: "member" });
      for (const role of ["guest", "viewer", "member", "admin"]) {
        const answer = await changeRole(admin.browser, target.memberId, role);
        expect([role, answer.ok]).toEqual([role, true]);
        expect(await memberRows(admin.workspaceId)).toContainEqual({ email: target.person.email, role });
      }
    });
  });

  describe("workspace management is the Admin's", () => {
    it("refuses a Member, a Guest and a Viewer inviting, changing a role, removing someone and renaming the workspace", async () => {
      const admin = await adminWithWorkspace("rights-admin");
      const people = {
        member: await join(outbound, admin.browser, "member"),
        guest: await join(outbound, admin.browser, "guest"),
        viewer: await join(outbound, admin.browser, "viewer"),
      };
      // Each one tries on the next, so the target is never an Admin.
      const targets = { member: people.guest, guest: people.viewer, viewer: people.member };
      for (const role of ["member", "guest", "viewer"] as const) {
        const { browser } = people[role];
        const target = targets[role];
        const answers = {
          invite: await invite(browser, person("by-" + role).email, "member"),
          changeRole: await changeRole(browser, target.memberId, "viewer"),
          remove: await remove(browser, target.memberId),
          rename: await doorUpdate(browser, admin.workspaceId, { name: `Renamed by a ${role}` }),
        };
        expect(
          Object.fromEntries(Object.entries(answers).map(([action, answer]) => [action, doorCodeOf(answer)])),
        ).toEqual({
          invite: "YOU_ARE_NOT_ALLOWED_TO_INVITE_USERS_TO_THIS_ORGANIZATION",
          changeRole: "YOU_ARE_NOT_ALLOWED_TO_UPDATE_THIS_MEMBER",
          remove: "YOU_ARE_NOT_ALLOWED_TO_DELETE_THIS_MEMBER",
          rename: "YOU_ARE_NOT_ALLOWED_TO_UPDATE_THIS_ORGANIZATION",
        });
      }
      expect(await memberRows(admin.workspaceId)).toEqual(
        [
          { email: admin.person.email, role: "admin" },
          { email: people.member.person.email, role: "member" },
          { email: people.guest.person.email, role: "guest" },
          { email: people.viewer.person.email, role: "viewer" },
        ].sort((a, b) => a.email.localeCompare(b.email)),
      );
      expect((await workspaceRow(admin.workspaceId)).name).toBe("Wren's studio");
      expect(
        (
          await connection`select count(*)::int as n from invitation where organization_id = ${admin.workspaceId} and status = 'pending'`
        )[0].n,
      ).toBe(0);
    });
  });

  describe("removal and role changes apply on the next request", () => {
    it("stops a removed person seeing the workspace on their next request", async () => {
      const admin = await adminWithWorkspace("remover");
      const removed = await join(outbound, admin.browser, "member", "removed");
      expect(await ownRole(removed.browser)).toMatchObject({ ok: true, data: { role: "member" } });

      doorData(await remove(admin.browser, removed.memberId));
      const full = await removed.browser.door((api, asCaller) =>
        api.getFullOrganization({ ...asCaller, query: { organizationId: admin.workspaceId } }),
      );
      expect(doorCodeOf(full)).toBe("USER_IS_NOT_A_MEMBER_OF_THE_ORGANIZATION");
      expect(await removed.browser.door((api, asCaller) => api.listOrganizations(asCaller))).toEqual({
        ok: true,
        data: [],
      });
    });

    it("shows a changed role on the person's next request", async () => {
      const admin = await adminWithWorkspace("role-changer");
      const changed = await join(outbound, admin.browser, "member", "changed");
      expect(await ownRole(changed.browser)).toMatchObject({ ok: true, data: { role: "member" } });
      doorData(await changeRole(admin.browser, changed.memberId, "viewer"));
      expect(await ownRole(changed.browser)).toMatchObject({ ok: true, data: { role: "viewer" } });
    });
  });

  // Runs last: vitest runs a file's tests in order.
  it("has Lane's own words for every error code these tests met, none of them the generic line", () => {
    expect(codes.met.size).toBeGreaterThanOrEqual(8);
    expect(codes.withoutLaneWords()).toEqual([]);
  });
});
