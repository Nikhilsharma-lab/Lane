/**
 * #210, #396 (spec #383 "Settings", Members; stories 57–65): Admins invite people as, and change people to, Admin,
 * Member or Viewer, in every workspace (#393), cancel invitations and remove people. The actions run as the
 * person whose browser calls them, through Lane's server door and the session seam, on a local lane_test database.
 * Only outbound HTTP and the payment provider are faked.
 */
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadMembers } from "@/lib/data/members";
import type { PaymentProvider, SeatChange } from "@/lib/payment-provider";
import {
  AuthBrowser,
  authRouteTestFile,
  fakeOutbound,
  switchOnAuthRoute,
  type Outbound,
} from "@/test/auth-route-browser";
import { inviteToWorkspace, revokeInvitation } from "./actions";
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
  "members-actions-inviting.test",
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
const invitations = async (orgId: string) =>
  (
    await connection`select email, role, status from invitation where organization_id = ${orgId} order by created_at`
  ).map((row) => ({ ...row }));
const invitationTo = async (email: string) =>
  (await connection`select id from invitation where email = ${email}`)[0].id as string;

describe("inviting someone", () => {
  const invite = (admin: Caller, email: string, role: string) =>
    admin.browser.action(() => inviteToWorkspace({ email, role }, admin.ctx));

  it.each(ROLES)("as %s makes one pending invitation to this workspace and sends one email", async (role) => {
    const admin = await adminWithWorkspace();
    const email = newAddress();
    expect(await invite(admin, `  ${email.toUpperCase()} `, role)).toEqual({ success: true });
    expect(await invitations(admin.orgId)).toEqual([{ email, role, status: "pending" }]);
    expect(outbound.emails().map((sent) => sent.to)).toEqual([[email]]);
  });

  it("refuses a role that isn't one of the three, Guest included, and a bad address, and sends nothing", async () => {
    const admin = await adminWithWorkspace();
    for (const role of ["owner", "guest", "org:guest", "Guest", "admin,member", ""])
      expect(await invite(admin, newAddress(), role)).toEqual({ error: "Choose Admin, Member or Viewer." });
    // #288 (D27): the same two messages the invite field shows.
    expect(await invite(admin, "  ", "member")).toEqual({ error: "Enter an email address.", field: "email" });
    expect(await invite(admin, "not-an-address", "member")).toEqual({
      error: "Enter a valid email address.",
      field: "email",
    });
    expect(await invitations(admin.orgId)).toEqual([]);
    expect(outbound.emails()).toEqual([]);
  });

  it.each(refusedAs("Only Admins can invite people to this workspace."))(
    "refuses a %s inviting anyone as any role, and sends nothing",
    async (role, refusal) => {
      const admin = await adminWithWorkspace();
      const { browser } = await join(outbound, admin.browser, role);
      outbound.calls.length = 0;
      for (const asked of ROLES)
        expect(await invite({ browser, ctx: admin.ctx }, newAddress(), asked)).toEqual({ error: refusal });
      expect((await loadMembers(admin.ctx, "admin")).invitations).toEqual([]);
      expect(outbound.emails()).toEqual([]);
    },
  );

  it("refuses an Admin of another workspace, and nobody signed in", async () => {
    const admin = await adminWithWorkspace();
    const other = await adminWithWorkspace("other");
    expect(await invite({ browser: other.browser, ctx: admin.ctx }, newAddress(), "member")).toEqual({
      error: "Only Admins can invite people to this workspace.",
    });
    expect(await invite({ browser: new AuthBrowser(), ctx: admin.ctx }, newAddress(), "member")).toMatchObject({
      sessionExpired: true,
    });
    expect(await invitations(admin.orgId)).toEqual([]);
  });

  it("says on the field when the address is already invited or already here", async () => {
    const admin = await adminWithWorkspace();
    const email = newAddress();
    await invite(admin, email, "viewer");
    const line = (address: string) => ({
      error: `${address} already has an invitation or is already in this workspace.`,
      field: "email",
    });
    expect(await invite(admin, email.toUpperCase(), "member")).toEqual(line(email));
    const memberEmail = `${await seated(admin.orgId, "member")}@${domain}`;
    expect(await invite(admin, memberEmail, "member")).toEqual(line(memberEmail));
    expect(await invitations(admin.orgId)).toEqual([{ email, role: "viewer", status: "pending" }]);
    expect(outbound.emails()).toHaveLength(1);
  });

  it("sends a new invitation to an address whose last one expired", async () => {
    const admin = await adminWithWorkspace();
    const email = newAddress();
    await invite(admin, email, "viewer");
    await connection`update invitation set expires_at = now() - interval '1 minute' where email = ${email}`;
    expect(await invite(admin, email, "member")).toEqual({ success: true });
    expect(outbound.emailsTo(email)).toHaveLength(2);
  });

  it("refuses when 100 invitations are waiting", async () => {
    const admin = await adminWithWorkspace();
    await connection`
      insert into invitation (id, organization_id, email, role, status, created_at, expires_at, inviter_id)
      select gen_random_uuid()::text, ${admin.orgId}, 'waiting-' || n || '@' || ${domain}, 'viewer', 'pending', now() - interval '2 days', now() + interval '5 days', ${admin.userId} from generate_series(1, 100) n`;
    expect(await invite(admin, newAddress(), "member")).toEqual({
      error:
        "This workspace already has 100 invitations waiting. Cancel some on the Members page in Settings, then invite again.",
    });
  });

  // Better Auth would send the invitation, and refuse the person as they accept it: its limit and Lane's are the same.
  it("refuses inviting anyone into a workspace of 100 people, where Better Auth lets nobody else join", async () => {
    const admin = await adminWithWorkspace();
    const [last, late] = [await signedIn(outbound, "last"), await signedIn(outbound, "late")];
    outbound.calls.length = 0;
    const others = await connection`
      insert into profiles (id, full_name, email)
      select gen_random_uuid()::text, 'Filler ' || n, 'filler-' || n || '-' || ${admin.orgId} || '@' || ${domain} from generate_series(1, 98) n returning id`;
    await connection`insert into member ${connection(others.map(({ id }) => ({ id: randomUUID(), organization_id: admin.orgId, user_id: id, role: "viewer", created_at: new Date() })))}`;
    for (const { person } of [last, late])
      expect(await invite(admin, person.email, "viewer")).toEqual({ success: true });
    const join = async ({ browser, person }: typeof last) =>
      browser.post("/organization/accept-invitation", { invitationId: await invitationTo(person.email) });
    expect((await join(last)).status).toBe(200);
    expect((await join(late)).body).toMatchObject({ code: "ORGANIZATION_MEMBERSHIP_LIMIT_REACHED" });
    // Proposed for Nikhil (#396).
    expect(await invite(admin, newAddress(), "member")).toEqual({
      error: "This workspace already has 100 people, Lane’s limit. Remove someone, then invite again.",
    });
    expect(await invitations(admin.orgId)).toHaveLength(2);
    expect(outbound.emails()).toHaveLength(2);
  });

  describe("at most 30 in 24 hours from one person (#349)", () => {
    /** Invitations this person sent so long ago, pending unless cancelled. */
    const sent = (admin: Admin, count: number, ago: string, orgId = admin.orgId, status = "pending") => connection`
      insert into invitation (id, organization_id, email, role, status, created_at, expires_at, inviter_id)
      select gen_random_uuid()::text, ${orgId}, gen_random_uuid()::text || '@' || ${domain}, 'viewer', ${status}, now() - ${ago}::interval, now() + interval '6 days', ${admin.userId} from generate_series(1, ${count}) n`;
    const sentBy = async (admin: Admin) =>
      (await connection`select count(*)::int as n from invitation where inviter_id = ${admin.userId}`)[0].n as number;
    // Proposed for Nikhil.
    const limit = (when: string) => ({
      error: `You’ve sent 30 invitations in the last 24 hours, Lane’s limit. You can invite again in ${when}.`,
    });

    it("counts every workspace's, cancelled ones too, and says when it works again", async () => {
      const admin = await adminWithWorkspace();
      const elsewhere = await createWorkspace(admin.browser);
      const ctx = { orgId: elsewhere };
      await sent(admin, 5, "25 hours");
      await sent(admin, 10, "19 hours 30 minutes", admin.orgId, "canceled");
      await sent(admin, 19, "1 hour");
      expect(await invite({ browser: admin.browser, ctx }, newAddress(), "viewer")).toEqual({ success: true });
      outbound.calls.length = 0;
      expect(await invite({ browser: admin.browser, ctx }, newAddress(), "viewer")).toEqual(limit("5 hours"));
      expect(await invitations(elsewhere)).toHaveLength(1);
      expect(outbound.emails()).toEqual([]);

      await connection`update invitation set created_at = now() - interval '23 hours 47 minutes 30 seconds' where inviter_id = ${admin.userId} and status = 'canceled'`;
      expect(await invite({ browser: admin.browser, ctx }, newAddress(), "viewer")).toEqual(limit("13 minutes"));
      await connection`update invitation set created_at = now() - interval '24 hours 1 second' where inviter_id = ${admin.userId} and status = 'canceled'`;
      expect(await invite({ browser: admin.browser, ctx }, newAddress(), "viewer")).toEqual({ success: true });
    });

    it("leaves another Admin of the workspace their own 30, and counts no refused invitation", async () => {
      const admin = await adminWithWorkspace();
      const other = { ...(await join(outbound, admin.browser, "admin")), ...admin.ctx, ctx: admin.ctx };
      const taken = newAddress();
      expect(await invite(other, taken, "viewer")).toEqual({ success: true });
      await sent(admin, 28, "1 hour");
      // `join` sent one of the Admin's, so this is their 30th; the refusals before it made none.
      for (const refused of [taken, "not-an-address"])
        expect(await invite(admin, refused, "viewer")).toMatchObject({ field: "email" });
      expect(await invite(admin, newAddress(), "viewer")).toEqual({ success: true });
      expect(await invite(admin, newAddress(), "viewer")).toEqual(limit("23 hours"));
      expect(await invite(other, newAddress(), "viewer")).toEqual({ success: true });
    });

    it("holds for invitations sent at the same moment, and lets the rest of the 30 through after", async () => {
      const admin = await adminWithWorkspace();
      await sent(admin, 25, "1 hour");
      const answers = await Promise.all(Array.from({ length: 20 }, () => invite(admin, newAddress(), "viewer")));
      const through = answers.filter((answer) => "success" in answer).length;
      expect(through).toBeGreaterThanOrEqual(1);
      expect(await sentBy(admin)).toBe(25 + through);
      expect(await sentBy(admin)).toBeLessThanOrEqual(30);

      for (let left = 30 - (await sentBy(admin)); left > 0; left--)
        expect(await invite(admin, newAddress(), "viewer")).toEqual({ success: true });
      expect(await invite(admin, newAddress(), "viewer")).toEqual(limit("23 hours"));
    });

    it("holds for invitations at the same moment however long Lane's invitation history is (#543)", async () => {
      // Counting what someone sent reads every invitation, so a long history widens the moment between that and
      // counting the places in hand. Without #543's order, about 6 rounds in 10 let 31 through.
      await sent(await adminWithWorkspace("history"), 5000, "30 days", undefined, "canceled");
      for (let round = 0; round < 8; round++) {
        const admin = await adminWithWorkspace();
        await sent(admin, 25, "1 hour");
        await Promise.all(Array.from({ length: 20 }, () => invite(admin, newAddress(), "viewer")));
        expect(await sentBy(admin)).toBeLessThanOrEqual(30);
      }
    });
  });

  it("says when the invitation couldn't be sent, and how to send it again, which then works", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const admin = await adminWithWorkspace();
    const email = newAddress();
    outbound.resend = () => Response.json({ name: "application_error" }, { status: 500 });
    // The first sentence is the spec's; the second is proposed for Nikhil (#396).
    expect(await invite(admin, email, "member")).toEqual({
      error: "The invitation couldn’t be sent. Revoke it on the Members page in Settings, then invite them again.",
    });
    const listed = (await loadMembers(admin.ctx, "admin")).invitations;
    expect(listed.map((invitation) => invitation.email)).toEqual([email]);

    outbound.resend = () => Response.json({ id: "email_sent" });
    expect(await admin.browser.action(() => revokeInvitation({ invitationId: listed[0].id }, admin.ctx))).toEqual({
      success: true,
    });
    expect(await invite(admin, email, "member")).toEqual({ success: true });
  });
});
