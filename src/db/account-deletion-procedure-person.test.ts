/**
 * #404 (spec #383, #345 Q7): `docs/operations/account-deletion/`, run as written. Each SQL block in the document
 * starts with `-- step: <name>`; the tests run those blocks, with the operator's variables filled in, on the local
 * lane_test database, against people and workspaces made through the real auth route.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { claimFreeRequests, decideFreeRequests } from "@/lib/billing-free-requests";
import {
  AuthBrowser,
  authRouteTestFile,
  codeOf,
  doorData,
  doorInvite,
  fakeOutbound,
  signIn,
  signInWithGoogle,
  switchOnAuthRoute,
  type GoogleProfile,
  type Outbound,
} from "@/test/auth-route-browser";
import { PROCEDURE, type Someone, variablesFor } from "./account-deletion-procedure-fixtures";

const DOMAIN = "account-deletion-person.test";
const { connection: sql, signedIn, createWorkspace, join } = authRouteTestFile(DOMAIN);

let outbound: Outbound;
beforeEach(() => {
  switchOnAuthRoute();
  outbound = fakeOutbound();
});

// Deleted people no longer have an address at DOMAIN, so the shared clean-up can't find them.
afterAll(async () => {
  await sql`delete from organizations where slug like ${`${DOMAIN.replace(/[^a-z0-9]+/g, "-")}-%`}`;
  await sql`delete from profiles where email like 'former-member-%@deleted.invalid'`;
});

/** Runs one of the document's SQL blocks, stopping at the first error as `ON_ERROR_STOP` does. Answers each statement's rows. */
async function run(step: string, variables: Record<string, string>): Promise<Record<string, unknown>[][]> {
  const block = [...PROCEDURE.matchAll(/```sql\n([\s\S]*?)```/g)]
    .map((match) => match[1])
    .find((text) => text.startsWith(`-- step: ${step}\n`));
  if (!block) throw new Error(`The procedure has no step called ${step}`);
  const text = block.replace(/:'(\w+)'/g, (_, name: string) => {
    if (!(name in variables)) throw new Error(`The step ${step} needs ${name}`);
    return `'${variables[name].replaceAll("'", "''")}'`;
  });
  try {
    const results = await sql.unsafe(text);
    return (Array.isArray(results[0]) ? (results as unknown as Record<string, unknown>[][]) : [results]).map((rows) => [
      ...rows,
    ]);
  } catch (error) {
    await sql.unsafe("rollback");
    throw error;
  }
}

async function fileRequest(orgId: string, userId: string, title: string) {
  const [{ id }] =
    await sql`insert into requests (org_id, title, description, created_by) values (${orgId}, ${title}, 'A problem', ${userId}) returning id`;
  await sql`insert into comments (request_id, author_id, body) values (${id}, ${userId}, ${`Comment on ${title}`})`;
  return id as string;
}

it("works entirely in Lane: no step is in Clerk", () => {
  expect(PROCEDURE).not.toMatch(/clerk/i);
});

describe("deleting a person's account", () => {
  /** A workspace with two people to delete and an Admin who stays, and everything Lane stores about the two. */
  async function twoLeavers() {
    const stayer = await signedIn(outbound, "stayer");
    const orgId = await createWorkspace(stayer.browser);
    const leavers: (Someone & { google: GoogleProfile })[] = [];
    for (const label of ["wren", "ash"]) {
      const leaver = await join(outbound, stayer.browser, "admin", label);
      const google = { sub: randomUUID(), email: leaver.person.email, email_verified: true, name: leaver.person.name };
      await signInWithGoogle(new AuthBrowser(), outbound, google);
      // Another workspace invites them and they haven't answered; they invite someone who hasn't answered either.
      const elsewhere = await signedIn(outbound, `elsewhere-${label}`);
      await createWorkspace(elsewhere.browser);
      doorData(await doorInvite(elsewhere.browser, { email: leaver.person.email, role: "member" }));
      doorData(await doorInvite(leaver.browser, { email: `invited-by-${label}@${DOMAIN}`, role: "member" }));
      // A sign-in code and a reset code wait in their mailbox.
      expect(
        (
          await new AuthBrowser().post("/email-otp/send-verification-otp", {
            email: leaver.person.email,
            type: "sign-in",
          })
        ).status,
      ).toBe(200);
      expect(
        (await new AuthBrowser().post("/email-otp/request-password-reset", { email: leaver.person.email })).status,
      ).toBe(200);
      await fileRequest(orgId, leaver.userId, `${label}'s Request`);
      leavers.push({ ...leaver, google });
    }
    await sql`update profiles set last_workspace_id = ${orgId} where id in ${sql(leavers.map((leaver) => leaver.userId))}`;
    return { orgId, stayer, leavers };
  }

  async function leftOf({ userId, person }: Someone) {
    const [counts] = await sql`
      select
        (select count(*)::int from session where user_id = ${userId}) as sessions,
        (select count(*)::int from account where user_id = ${userId}) as accounts,
        (select count(*)::int from member where user_id = ${userId}) as members,
        (select count(*)::int from invitation where status = 'pending' and (inviter_id = ${userId} or email = ${person.email})) as pending_invitations,
        (select count(*)::int from invitation where email = ${person.email}) as invitations_to_them,
        (select count(*)::int from verification where identifier like ${`%-otp-${person.email}`}) as codes
    `;
    return counts;
  }

  it("leaves no session, sign-in method, membership, pending invitation or code for two people, deleted one after the other", async () => {
    const { leavers, stayer } = await twoLeavers();
    for (const leaver of leavers)
      expect(await leftOf(leaver)).toEqual({
        sessions: expect.any(Number),
        accounts: 2,
        members: 1,
        pending_invitations: 2,
        invitations_to_them: 2,
        codes: 2,
      });
    const stayerBefore = await leftOf(stayer);

    for (const leaver of leavers) {
      await run("delete-person", variablesFor(leaver));
      expect(await leftOf(leaver)).toEqual({
        sessions: 0,
        accounts: 0,
        members: 0,
        pending_invitations: 0,
        invitations_to_them: 0,
        codes: 0,
      });
    }
    expect(await leftOf(stayer)).toEqual(stayerBefore);
  });

  it("has a check that finds what is left before the deletion and nothing after it", async () => {
    const {
      leavers: [leaver],
    } = await twoLeavers();
    const stillThere = async () =>
      (await run("check-person", variablesFor(leaver)))[0]
        .filter((row) => Number(row.left_over) > 0)
        .map((row) => row.what);

    expect(await stillThere()).toEqual(
      expect.arrayContaining([
        "sessions",
        "sign-in methods",
        "memberships",
        "pending invitations",
        "stored codes",
        "profiles with the address",
      ]),
    );
    await run("delete-person", variablesFor(leaver));
    expect(await stillThere()).toEqual([]);
  });

  it("keeps both people's Requests and comments under Former member, with a different placeholder email each", async () => {
    const { leavers, orgId } = await twoLeavers();
    for (const leaver of leavers) await run("delete-person", variablesFor(leaver));

    expect(
      await sql`
      select r.title, requester.full_name as requester, c.body, author.full_name as author
      from requests r join profiles requester on requester.id = r.created_by
      join comments c on c.request_id = r.id join profiles author on author.id = c.author_id
      where r.org_id = ${orgId} order by r.request_number
    `,
    ).toEqual([
      {
        title: "wren's Request",
        requester: "Former member",
        body: "Comment on wren's Request",
        author: "Former member",
      },
      { title: "ash's Request", requester: "Former member", body: "Comment on ash's Request", author: "Former member" },
    ]);
    const profiles =
      await sql`select id, email, email_verified, image, last_workspace_id from profiles where id in ${sql(leavers.map((leaver) => leaver.userId))}`;
    expect(profiles).toHaveLength(2);
    expect(new Set(profiles.map((profile) => profile.email)).size).toBe(2);
    for (const profile of profiles)
      expect(profile).toMatchObject({
        email: `former-member-${profile.id}@deleted.invalid`,
        email_verified: false,
        image: null,
        last_workspace_id: null,
      });
  });

  it("leaves neither person any way to sign in", async () => {
    const { leavers } = await twoLeavers();
    const codes = leavers.map((leaver) =>
      outbound
        .emailsTo(leaver.person.email)
        .slice(-2)
        .map((email) => email.text.match(/\b\d{6}\b/)![0]),
    );
    for (const leaver of leavers) await run("delete-person", variablesFor(leaver));

    for (const [index, { person, browser, userId, google }] of leavers.entries()) {
      expect((await browser.get("/get-session")).body).toBeNull();
      const [{ email: placeholder }] = await sql`select email from profiles where id = ${userId}`;
      for (const email of [person.email, placeholder as string])
        expect(codeOf(await signIn(new AuthBrowser(), { ...person, email }))).toBe("INVALID_EMAIL_OR_PASSWORD");
      expect(
        codeOf(
          await new AuthBrowser().post("/email-otp/send-verification-otp", { email: person.email, type: "sign-in" }),
        ),
      ).toBe("NO_ACCOUNT");
      const [signInCode, resetCode] = codes[index];
      expect(
        (await new AuthBrowser().post("/sign-in/email-otp", { email: person.email, otp: signInCode })).status,
      ).toBe(400);
      expect(
        (
          await new AuthBrowser().post("/email-otp/reset-password", {
            email: person.email,
            otp: resetCode,
            password: "a-new-password-for-nobody",
          })
        ).status,
      ).toBe(400);
      // Google starts a new account for the address; it never reaches the kept profile.
      await signInWithGoogle(new AuthBrowser(), outbound, google);
      const [started] = await sql`select user_id from account where account_id = ${google.sub}`;
      expect(started.user_id).not.toBe(userId);
      expect(await sql`select id from session where user_id = ${userId}`).toEqual([]);
    }
  });

  it("removes the tokens Google returned with the sign-in method that holds them", async () => {
    const {
      leavers: [leaver],
    } = await twoLeavers();
    const tokens = () =>
      sql`select access_token, id_token from account where user_id = ${leaver.userId} and provider_id = 'google'`;
    expect(await tokens()).toEqual([{ access_token: expect.any(String), id_token: expect.any(String) }]);
    await run("delete-person", variablesFor(leaver));
    expect(await tokens()).toEqual([]);
  });

  it("deletes both people's own settings in every workspace, and nobody else's", async () => {
    const stayer = await signedIn(outbound, "settings-stayer");
    const workspaces = [await createWorkspace(stayer.browser), await createWorkspace(stayer.browser)];
    const leavers = [
      await join(outbound, stayer.browser, "member", "birch"),
      await join(outbound, stayer.browser, "member", "rowan"),
    ];
    for (const orgId of workspaces) {
      const requestId = await fileRequest(orgId, stayer.userId, "Needs someone");
      for (const { userId } of [stayer, ...leavers]) {
        await sql`insert into delivery_preferences (org_id, user_id, channel) values (${orgId}, ${userId}, 'off')`;
        await sql`insert into first_run_progress (org_id, user_id, guide) values (${orgId}, ${userId}, 'joined')`;
        await sql`insert into saved_views (org_id, owner_id, name, filters) values (${orgId}, ${userId}, 'Mine', ${sql.json({ status: "done" })})`;
        await sql`insert into standard_metrics_switched_off (org_id, user_id, metric_key) values (${orgId}, ${userId}, 'csat')`;
        await sql`insert into delivery_log (org_id, user_id, request_id, item_key, channel, outcome) values (${orgId}, ${userId}, ${requestId}, 'review', 'email', 'would_send')`;
        await sql`insert into request_subscriptions (org_id, request_id, user_id, state) values (${orgId}, ${requestId}, ${userId}, 'subscribed') on conflict do nothing`;
      }
    }
    const settingsOf = async (userId: string) => {
      const [rows] = await sql`
        select
          (select count(*)::int from delivery_preferences where user_id = ${userId}) as delivery_preferences,
          (select count(*)::int from first_run_progress where user_id = ${userId}) as first_run_progress,
          (select count(*)::int from saved_views where owner_id = ${userId}) as saved_views,
          (select count(*)::int from standard_metrics_switched_off where user_id = ${userId}) as standard_metrics_switched_off,
          (select count(*)::int from delivery_log where user_id = ${userId}) as delivery_log,
          (select count(*)::int from request_subscriptions where user_id = ${userId}) as request_subscriptions`;
      return { ...rows };
    };
    const everyTable = {
      delivery_preferences: 2,
      first_run_progress: 2,
      saved_views: 2,
      standard_metrics_switched_off: 2,
      delivery_log: 2,
      request_subscriptions: 2,
    };
    for (const { userId } of leavers) expect(await settingsOf(userId)).toEqual(everyTable);

    for (let time = 0; time < 2; time++) for (const leaver of leavers) await run("delete-person", variablesFor(leaver));

    for (const { userId } of leavers)
      expect(await settingsOf(userId)).toEqual({
        delivery_preferences: 0,
        first_run_progress: 0,
        saved_views: 0,
        standard_metrics_switched_off: 0,
        delivery_log: 0,
        request_subscriptions: 0,
      });
    expect(await settingsOf(stayer.userId)).toEqual(everyTable);
  });

  it("lists the workspaces the person created whose Free Requests were never decided, until they are", async () => {
    const creator = await signedIn(outbound, "undecided-creator");
    const [decided, undecided, neverCounted] = [
      await createWorkspace(creator.browser),
      await createWorkspace(creator.browser),
      await createWorkspace(creator.browser),
    ];
    const someoneElse = await signedIn(outbound, "undecided-other");
    const notTheirs = await createWorkspace(someoneElse.browser);
    // As Onboarding saves the creator; only `decided` then had its Free Requests decided. `neverCounted` has no billing row.
    await sql`update organizations set owner_id = ${creator.userId} where id in ${sql([decided, undecided, neverCounted])}`;
    await sql`update organizations set owner_id = ${someoneElse.userId} where id = ${notTheirs}`;
    for (const orgId of [decided, undecided, notTheirs]) await fileRequest(orgId, creator.userId, "Counted");
    await claimFreeRequests({ orgId: decided }, `founder@${randomUUID().slice(0, 8)}.test`);

    const undecidedOf = async () => (await run("look-up", variablesFor(creator)))[1].map((row) => row.id).sort();
    expect(await undecidedOf()).toEqual([undecided, neverCounted].sort());
    for (const orgId of [undecided, neverCounted]) await decideFreeRequests({ orgId });
    expect(await undecidedOf()).toEqual([]);
  });

  it("finds the person, and names the workspaces whose only Admin they are", async () => {
    const admin = await signedIn(outbound, "only-admin");
    const alone = await createWorkspace(admin.browser);
    const shared = await createWorkspace(admin.browser);
    const member = await join(outbound, admin.browser, "member", "of-shared");

    const [found] = await run("find-person", { person_email: admin.person.email.toUpperCase() });
    expect(found.map((row) => row.id)).toEqual([admin.userId]);

    const onlyAdminOf = async () =>
      (await run("only-admin", variablesFor(admin)))[0].map((row) => ({
        id: row.id,
        others: Number(row.other_people),
      }));
    expect(await onlyAdminOf()).toEqual(
      expect.arrayContaining([
        { id: alone, others: 0 },
        { id: shared, others: 1 },
      ]),
    );
    await run("make-admin", { org_id: shared, new_admin_id: member.userId });
    expect(await onlyAdminOf()).toEqual([{ id: alone, others: 0 }]);
  });
});
