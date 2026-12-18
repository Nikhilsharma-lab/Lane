/**
 * #373 (spec #369): workspaces, Lane's three roles and invitations on Better Auth's organization plugin, with no Owner.
 * A browser's own calls go to `/api/auth/[...all]` as it sends them; the ones it can't make there (auth-routes.test.ts)
 * go through Lane's server door, as Lane's Server Actions make them. On a local lane_test database, with only outbound
 * HTTP faked.
 */
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AuthBrowser,
  authRouteTestFile,
  codesMet,
  doorData,
  doorUpdate,
  fakeOutbound,
  signInWithGoogle,
  switchOnAuthRoute,
  type Outbound,
} from "@/test/auth-route-browser";
import { authErrorCopy } from "@/lib/auth-error-copy";
import { invite } from "./auth-workspaces-fixtures";

const {
  connection,
  domain: DOMAIN,
  person,
  signedIn,
  createWorkspace,
} = authRouteTestFile("auth-workspaces-invitations.test");

/** Every error code these tests met, so the last test can check each one has Lane's words. */
const codes = codesMet();
const codeOf = codes.codeOf;
const doorCodeOf = codes.doorCodeOf;

let outbound: Outbound;

const invitationId = (answer: Awaited<ReturnType<typeof invite>>) => doorData(answer).id;
const invitationRow = async (id: string) =>
  (await connection`select email, role, status, expires_at, created_at from invitation where id = ${id}`)[0];

/** A signed-in Admin with a new workspace, active in their browser. */
async function adminWithWorkspace(label: string) {
  const admin = await signedIn(outbound, label);
  const workspaceId = await createWorkspace(admin.browser);
  const memberId = (await connection`select id from member where organization_id = ${workspaceId}`)[0].id as string;
  return { ...admin, workspaceId, memberId };
}

const create = (browser: AuthBrowser, body: { name: string; slug: string }) =>
  browser.door((api, asCaller) => api.createOrganization({ ...asCaller, body }));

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

  describe("creating a workspace", () => {
    it("makes the creator's member row admin, and keeps no logo or metadata on create or update", async () => {
      const { person: wren, browser } = await signedIn(outbound, "creator");
      const id = await createWorkspace(browser, {
        logo: "https://pictures.example/logo.png",
        metadata: { colour: "teal" },
      });
      expect(await memberRows(id)).toEqual([{ email: wren.email, role: "admin" }]);
      expect(await workspaceRow(id)).toEqual({ name: "Wren's studio", logo: null, metadata: null });

      doorData(
        await doorUpdate(browser, id, {
          name: "Wren's other studio",
          logo: "https://pictures.example/new.png",
          metadata: { colour: "red" },
        }),
      );
      expect(await workspaceRow(id)).toEqual({ name: "Wren's other studio", logo: null, metadata: null });
    });

    it("refuses a workspace URL another workspace already uses, with Lane's words saying to choose another", async () => {
      const { browser } = await signedIn(outbound, "slug-taken");
      const id = await createWorkspace(browser);
      const slug = (await connection`select slug from organizations where id = ${id}`)[0].slug as string;
      const other = await createWorkspace(browser);
      // Better Auth gives creating one code, and checking or changing a URL another.
      const answers = {
        create: await create(browser, { name: "Wren's second studio", slug }),
        check: await browser.door((api, asCaller) => api.checkOrganizationSlug({ ...asCaller, body: { slug } })),
        update: await doorUpdate(browser, other, { slug }),
      };
      expect(
        Object.fromEntries(Object.entries(answers).map(([action, answer]) => [action, doorCodeOf(answer)])),
      ).toEqual({
        create: "ORGANIZATION_ALREADY_EXISTS",
        check: "ORGANIZATION_SLUG_ALREADY_TAKEN",
        update: "ORGANIZATION_SLUG_ALREADY_TAKEN",
      });
      for (const answer of Object.values(answers))
        expect(authErrorCopy(doorCodeOf(answer))).toBe(
          "Another workspace already uses this URL. Choose a different one, then try again.",
        );
      expect((await connection`select id from organizations where slug = ${slug}`).map((row) => row.id)).toEqual([id]);
    });

    it("refuses deleting a workspace", async () => {
      const { browser } = await signedIn(outbound, "deleter");
      const id = await createWorkspace(browser);
      const answer = await browser.door((api, asCaller) =>
        api.deleteOrganization({ ...asCaller, body: { organizationId: id } }),
      );
      expect(doorCodeOf(answer)).toBe("ORGANIZATION_DELETION_DISABLED");
      expect(await workspaceRow(id)).toBeDefined();
    });
  });

  describe("invitations", () => {
    it("emails one invitation through Resend, linking to /invite/<id>, that expires 7 days after it was sent", async () => {
      const { browser: admin } = await signedIn(outbound, "inviter");
      await createWorkspace(admin);
      const invitee = person("invitee");
      const answer = await invite(admin, invitee.email, "member");
      const id = invitationId(answer);
      const emails = outbound.emailsTo(invitee.email);
      expect(emails).toHaveLength(1);
      expect(emails[0].subject).toBe("You’re invited to a Lane workspace");
      expect(emails[0].text).toContain(`Wren inviter invited you to join Wren's studio on Lane as a Member.`);
      expect(emails[0].text.match(/https?:\/\/\S+/g)).toEqual([`http://localhost:3000/invite/${id}`]);
      const row = await invitationRow(id);
      expect(row).toMatchObject({ email: invitee.email, role: "member", status: "pending" });
      expect(row.expires_at.getTime() - row.created_at.getTime()).toBeCloseTo(7 * 24 * 60 * 60 * 1000, -4);
    });

    it("sends again on a resend, with the invitation's new expiry", async () => {
      const { browser: admin } = await signedIn(outbound, "resender");
      await createWorkspace(admin);
      const invitee = person("resent");
      const first = await invite(admin, invitee.email, "viewer");
      await connection`update invitation set expires_at = now() + interval '1 day' where id = ${invitationId(first)}`;
      const again = await invite(admin, invitee.email, "viewer", { resend: true });
      expect(invitationId(again)).toBe(invitationId(first));
      const emails = outbound.emailsTo(invitee.email);
      expect(emails).toHaveLength(2);
      expect(emails[1].text).toContain(`http://localhost:3000/invite/${invitationId(first)}`);
      const row = await invitationRow(invitationId(first));
      expect(row.expires_at.getTime() - Date.now()).toBeGreaterThan(6.9 * 24 * 60 * 60 * 1000);
    });

    it("answers INVITATION_NOT_SENT when the email couldn't be sent, keeps the invitation, and logs neither the address nor the link", async () => {
      const errors = vi.spyOn(console, "error").mockImplementation(() => {});
      const { browser: admin } = await signedIn(outbound, "unsent");
      const workspaceId = await createWorkspace(admin);
      const invitee = person("not-reached");
      outbound.resend = () => new Response("{}", { status: 503 });
      const answer = await invite(admin, invitee.email, "viewer");
      expect(doorCodeOf(answer)).toBe("INVITATION_NOT_SENT");
      const rows =
        await connection`select id, role, status from invitation where organization_id = ${workspaceId} and email = ${invitee.email}`;
      expect(rows.map(({ role, status }) => ({ role, status }))).toEqual([{ role: "viewer", status: "pending" }]);

      const lines = errors.mock.calls.map((args) => args.map(String).join(" "));
      expect(lines.some((line) => line.includes("[auth-email]"))).toBe(true);
      for (const line of lines) {
        expect(line).not.toContain(invitee.email.split("@")[0]);
        expect(line).not.toContain("/invite/");
        expect(line).not.toContain(rows[0].id);
      }
    });

    it("is accepted only by a signed-in account whose verified email matches it", async () => {
      const { browser: admin } = await signedIn(outbound, "accept-admin");
      const workspaceId = await createWorkspace(admin);
      const { person: invitee, browser: inviteeBrowser } = await signedIn(outbound, "accepter");
      const id = invitationId(await invite(admin, invitee.email, "member"));

      const { browser: someoneElse } = await signedIn(outbound, "not-invited");
      const wrongAccount = await someoneElse.post("/organization/accept-invitation", { invitationId: id });
      expect([wrongAccount.status, codeOf(wrongAccount)]).toEqual([403, "YOU_ARE_NOT_THE_RECIPIENT_OF_THE_INVITATION"]);

      const signedOut = await new AuthBrowser().post("/organization/accept-invitation", { invitationId: id });
      expect([signedOut.status, codeOf(signedOut)]).toEqual([401, "UNAUTHORIZED"]);

      const accepted = await inviteeBrowser.post("/organization/accept-invitation", { invitationId: id });
      expect(accepted.status).toBe(200);
      expect(await memberRows(workspaceId)).toContainEqual({ email: invitee.email, role: "member" });
      expect((await invitationRow(id)).status).toBe("accepted");
    });

    it("refuses an account whose email isn't verified, even when it matches", async () => {
      const { browser: admin } = await signedIn(outbound, "unverified-admin");
      const workspaceId = await createWorkspace(admin);
      const unverified = person("unverified");
      const id = invitationId(await invite(admin, unverified.email, "member"));
      // Google can sign someone in whose email it hasn't verified; Lane's own sign-up can't.
      const browser = new AuthBrowser();
      const google = await signInWithGoogle(browser, outbound, {
        sub: randomUUID(),
        email: unverified.email,
        email_verified: false,
        name: "Una Verified",
      });
      expect(google.status).toBe(302);
      expect((await browser.get("/get-session")).body).toMatchObject({
        user: { email: unverified.email, emailVerified: false },
      });

      const answer = await browser.post("/organization/accept-invitation", { invitationId: id });
      expect([answer.status, codeOf(answer)]).toEqual([
        403,
        "EMAIL_VERIFICATION_REQUIRED_BEFORE_ACCEPTING_OR_REJECTING_INVITATION",
      ]);
      expect((await memberRows(workspaceId)).map((row) => row.email)).not.toContain(unverified.email);
    });
  });

  describe("an invitation that can't be used", () => {
    it("refuses accepting an expired invitation", async () => {
      const admin = await adminWithWorkspace("expired-admin");
      const { person: invitee, browser } = await signedIn(outbound, "expired-invitee");
      const id = invitationId(await invite(admin.browser, invitee.email, "member"));
      await connection`update invitation set expires_at = now() - interval '1 second' where id = ${id}`;
      const answer = await browser.post("/organization/accept-invitation", { invitationId: id });
      expect([answer.status, codeOf(answer)]).toEqual([400, "INVITATION_NOT_FOUND"]);
      expect((await memberRows(admin.workspaceId)).map((row) => row.email)).not.toContain(invitee.email);
    });

    it("refuses a 101st pending invitation", async () => {
      const admin = await adminWithWorkspace("invitation-limit");
      const inviterId = (await connection`select id from profiles where email = ${admin.person.email}`)[0].id as string;
      await connection`
        insert into invitation (id, organization_id, email, role, status, expires_at, inviter_id)
        select gen_random_uuid()::text, ${admin.workspaceId}, 'pending-' || n || '-' || ${admin.workspaceId} || '@' || ${DOMAIN}, 'member', 'pending', now() + interval '7 days', ${inviterId}
        from generate_series(1, 100) n`;
      const answer = await invite(admin.browser, person("one-too-many").email, "member");
      expect(doorCodeOf(answer)).toBe("INVITATION_LIMIT_REACHED");
    });

    it("refuses accepting into a workspace that already has 100 people", async () => {
      const admin = await adminWithWorkspace("member-limit");
      const { person: invitee, browser } = await signedIn(outbound, "hundred-and-first");
      const id = invitationId(await invite(admin.browser, invitee.email, "member"));
      const others = await connection`
        insert into profiles (id, full_name, email)
        select gen_random_uuid()::text, 'Filler ' || n, 'filler-' || n || '-' || ${admin.workspaceId} || '@' || ${DOMAIN}
        from generate_series(1, 99) n returning id`;
      await connection`insert into member ${connection(others.map((other) => ({ id: randomUUID(), organization_id: admin.workspaceId, user_id: other.id, role: "member", created_at: new Date() })))}`;
      const answer = await browser.post("/organization/accept-invitation", { invitationId: id });
      expect([answer.status, codeOf(answer)]).toEqual([403, "ORGANIZATION_MEMBERSHIP_LIMIT_REACHED"]);
      expect((await invitationRow(id)).status).toBe("pending");
    });
  });

  // Runs last: vitest runs a file's tests in order.
  it("has Lane's own words for every error code these tests met, none of them the generic line", () => {
    expect(codes.met.size).toBeGreaterThanOrEqual(10);
    expect(codes.withoutLaneWords()).toEqual([]);
  });
});
