/**
 * #210, #396 (spec #383 "Settings", Members; stories 57–65): Admins invite people as, and change people to, Admin,
 * Member, Guest or Viewer, in every workspace (#393), cancel invitations and remove people. The actions run as the
 * person whose browser calls them, through Lane's server door and the session seam, on a local lane_test database.
 * Only outbound HTTP and the payment provider are faked.
 */
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { guardOwnerOrAdmin } from "@/lib/auth-guard";
import { AUTH_ERROR_COPY } from "@/lib/auth-error-copy";
import { loadMembers } from "@/lib/data/members";
import type { PaymentProvider, SeatChange } from "@/lib/payment-provider";
import { readSession } from "@/lib/session";
import {
  AuthBrowser,
  authRouteTestFile,
  fakeOutbound,
  switchOnAuthRoute,
  type Outbound,
} from "@/test/auth-route-browser";
import { inviteToWorkspace, removeMember, revokeInvitation } from "./actions";
import { ROLES, refusedAs } from "./members-actions-fixtures";

const stand = vi.hoisted(() => ({ provider: null as null | (PaymentProvider & { seatChanges: SeatChange[] }) }));
vi.mock("@/lib/payment-provider", async (original) => ({
  ...(await original<typeof import("@/lib/payment-provider")>()),
  paymentProvider: () => stand.provider,
}));

vi.mock("next/cache", async (original) => ({
  ...(await original<typeof import("next/cache")>()),
  revalidatePath: vi.fn(),
}));

const { connection, domain, person, signedIn, createWorkspace, join } = authRouteTestFile(
  "members-actions-removing.test",
);

let outbound: Outbound;
beforeEach(() => {
  switchOnAuthRoute();
  outbound = fakeOutbound();
});

/** A signed-in Admin with a new workspace. */
async function adminWithWorkspace(label = "admin") {
  const admin = await signedIn(outbound, label);
  const orgId = await createWorkspace(admin.browser);
  outbound.calls.length = 0;
  return { ...admin, orgId, ctx: { orgId } };
}
type Admin = Awaited<ReturnType<typeof adminWithWorkspace>>;
type Caller = Pick<Admin, "browser" | "ctx">;

/** Someone in the workspace who never acts: their rows only. */
async function seated(orgId: string, role: string) {
  const userId = `user_${randomUUID()}`;
  await connection`insert into profiles (id, full_name, email) values (${userId}, ${`Seated ${role}`}, ${`${userId}@${domain}`})`;
  await connection`insert into member (id, organization_id, user_id, role, created_at) values (${randomUUID()}, ${orgId}, ${userId}, ${role}, now())`;
  return userId;
}
const newAddress = () => person("invitee").email;
const roleOf = async (orgId: string, userId: string) =>
  (await connection`select role from member where organization_id = ${orgId} and user_id = ${userId}`)[0]?.role ?? null;
const invitations = async (orgId: string) =>
  (
    await connection`select email, role, status from invitation where organization_id = ${orgId} order by created_at`
  ).map((row) => ({ ...row }));
const invitationTo = async (email: string) =>
  (await connection`select id from invitation where email = ${email}`)[0].id as string;

/** A Request this person filed and a comment they wrote on it; answers how many of each are left. */
async function requestAndComment(orgId: string, userId: string) {
  const [{ id }] =
    await connection`insert into requests (org_id, title, description, created_by) values (${orgId}, 'Checkout fails', 'On mobile', ${userId}) returning id`;
  await connection`insert into comments (request_id, author_id, body) values (${id}, ${userId}, 'Seen again today')`;
  return async () => {
    const [left] = await connection`
      select (select count(*)::int from requests where id = ${id} and created_by = ${userId}) as requests,
             (select count(*)::int from comments where request_id = ${id} and author_id = ${userId}) as comments`;
    return { ...left };
  };
}

describe("cancelling an invitation", () => {
  const cancel = (admin: Caller, invitationId: string) =>
    admin.browser.action(() => revokeInvitation({ invitationId }, admin.ctx));
  const gone = { error: "That invitation isn’t pending any more. Reload to see the latest." };

  it("leaves a link that can't be accepted, and an invitation that isn't pending any more", async () => {
    const admin = await adminWithWorkspace();
    const invitee = await signedIn(outbound, "invitee");
    await admin.browser.action(() => inviteToWorkspace({ email: invitee.person.email, role: "member" }, admin.ctx));
    const invitationId = await invitationTo(invitee.person.email);
    expect(await cancel(admin, invitationId)).toEqual({ success: true });
    expect((await loadMembers(admin.ctx, "admin")).invitations).toEqual([]);

    const accepted = await invitee.browser.post("/organization/accept-invitation", { invitationId });
    expect([accepted.status, accepted.body]).toEqual([400, expect.objectContaining({ code: "INVITATION_NOT_FOUND" })]);
    expect(await roleOf(admin.orgId, invitee.userId)).toBeNull();
    expect(await cancel(admin, invitationId)).toEqual(gone);
  });

  // The accept is written, and not yet visible, as the Admin's cancel starts.
  it("leaves one being accepted at that moment accepted, and says it isn't pending", async () => {
    const admin = await adminWithWorkspace();
    const email = newAddress();
    await admin.browser.action(() => inviteToWorkspace({ email, role: "member" }, admin.ctx));
    const invitationId = await invitationTo(email);
    let answer: ReturnType<typeof cancel>;
    await connection.begin(async (accepting) => {
      await accepting`update invitation set status = 'accepted' where id = ${invitationId}`;
      answer = cancel(admin, invitationId);
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    expect(await answer!).toEqual(gone);
    expect(await invitations(admin.orgId)).toEqual([{ email, role: "member", status: "accepted" }]);
  });

  it("refuses another workspace's invitation, even from someone who is an Admin there too", async () => {
    const admin = await adminWithWorkspace();
    const email = newAddress();
    await admin.browser.action(() => inviteToWorkspace({ email, role: "member" }, admin.ctx));
    const second = await createWorkspace(admin.browser);
    expect(await cancel({ browser: admin.browser, ctx: { orgId: second } }, await invitationTo(email))).toEqual(gone);
    expect(await invitations(admin.orgId)).toEqual([{ email, role: "member", status: "pending" }]);
  });

  it.each(refusedAs("Only Admins can revoke invitations."))("refuses a %s", async (role, refusal) => {
    const admin = await adminWithWorkspace();
    const { browser } = await join(outbound, admin.browser, role);
    const email = newAddress();
    await admin.browser.action(() => inviteToWorkspace({ email, role: "guest" }, admin.ctx));
    expect(await cancel({ browser, ctx: admin.ctx }, await invitationTo(email))).toEqual({ error: refusal });
    expect(await invitations(admin.orgId)).toContainEqual({ email, role: "guest", status: "pending" });
  });
});

describe("removing someone", () => {
  const remove = (admin: Caller, userId: string) => admin.browser.action(() => removeMember({ userId }, admin.ctx));
  const NOT_ALLOWED = { ok: false, code: "YOU_ARE_NOT_ALLOWED_TO_DELETE_THIS_MEMBER" };
  const NOT_HERE = { ok: false, code: "MEMBER_NOT_FOUND" };

  it.each(ROLES)(
    "takes a person who is %s out on their next read, and keeps their Requests, comments and profile",
    async (role) => {
      const admin = await adminWithWorkspace();
      const teammate = await join(outbound, admin.browser, role);
      const history = await requestAndComment(admin.orgId, teammate.userId);
      expect(await remove(admin, teammate.userId)).toEqual({ ok: true });

      expect(await teammate.browser.action(() => readSession())).toEqual({
        userId: teammate.userId,
        orgId: null,
        role: null,
      });
      expect(await teammate.browser.action(() => guardOwnerOrAdmin(admin.orgId, "no"))).toEqual({ error: "no" });
      expect(await history()).toEqual({ requests: 1, comments: 1 });
      expect(await connection`select id from profiles where id = ${teammate.userId}`).toHaveLength(1);
      expect((await loadMembers(admin.ctx, "admin")).people.map((each) => each.userId)).toEqual([admin.userId]);
      expect(await remove(admin, teammate.userId)).toEqual(NOT_HERE);
    },
  );

  it("refuses removing yourself, though the workspace has another Admin", async () => {
    const admin = await adminWithWorkspace();
    await seated(admin.orgId, "admin");
    expect(await remove(admin, admin.userId)).toEqual({ ok: false, code: "CANNOT_REMOVE_YOURSELF" });
    expect(await roleOf(admin.orgId, admin.userId)).toBe("admin");
    // Proposed for Nikhil (#396).
    expect(AUTH_ERROR_COPY.CANNOT_REMOVE_YOURSELF).toBe(
      "You can’t remove yourself. Leave the workspace in Settings instead.",
    );
  });

  it.each(["member", "guest", "viewer"])("refuses a %s removing anyone", async (role) => {
    const admin = await adminWithWorkspace();
    const { browser } = await join(outbound, admin.browser, role);
    const target = await seated(admin.orgId, "viewer");
    for (const userId of [target, admin.userId])
      expect(await remove({ browser, ctx: admin.ctx }, userId)).toEqual(NOT_ALLOWED);
    expect([await roleOf(admin.orgId, target), await roleOf(admin.orgId, admin.userId)]).toEqual(["viewer", "admin"]);
  });

  it("refuses removing someone from another workspace, and nobody signed in", async () => {
    const admin = await adminWithWorkspace();
    const other = await adminWithWorkspace("other");
    const elsewhere = await seated(other.orgId, "member");
    expect(await remove(admin, elsewhere)).toEqual(NOT_HERE);
    expect(await remove(admin, "")).toEqual(NOT_HERE);
    expect(await remove({ browser: admin.browser, ctx: other.ctx }, elsewhere)).toEqual({
      ok: false,
      code: "WORKSPACE_NOT_OPEN",
    });
    expect(await remove({ browser: new AuthBrowser(), ctx: other.ctx }, elsewhere)).toEqual({
      ok: false,
      code: "UNAUTHORIZED",
    });
    expect(await roleOf(other.orgId, elsewhere)).toBe("member");
  });

  it("takes someone out of this workspace only", async () => {
    const admin = await adminWithWorkspace();
    const teammate = await join(outbound, admin.browser, "member");
    const own = await createWorkspace(teammate.browser);
    expect(await remove(admin, teammate.userId)).toEqual({ ok: true });
    expect([await roleOf(admin.orgId, teammate.userId), await roleOf(own, teammate.userId)]).toEqual([null, "admin"]);
  });
});
