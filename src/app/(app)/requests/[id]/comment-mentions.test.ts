/**
 * #623 (spec #620, decided in #611): @mentions in comments, driven through addComment and the Request page's loader
 * against the real test database. What's asserted is what a person can observe: what their Inbox holds, whether the
 * Request page shows them subscribed, and how the comment shows each mention.
 */
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db, requests } from "@/db";
import { mentionToken } from "@/lib/comment-mentions";
import type { Session } from "@/lib/session";
import { setMembers } from "@/test/member-fixtures";
import { requireTestDatabase } from "@/test/test-database";

const ORG = "org_comment_mentions";
const OTHER_ORG = "org_comment_mentions_other";
const ADMIN = "cm_admin";
const REQUESTER = "cm_requester";
const MEMBER = "cm_member";
const VIEWER = "cm_viewer";
const GUEST = "cm_guest";
const OTHER_GUEST = "cm_other_guest";
const OUTSIDER = "cm_outsider";
const ROLES: Record<string, NonNullable<Session["role"]>> = {
  [ADMIN]: "admin",
  [REQUESTER]: "member",
  [MEMBER]: "member",
  [VIEWER]: "viewer",
  [GUEST]: "guest",
  [OTHER_GUEST]: "guest",
};
const session = vi.hoisted((): Session => ({ userId: "cm_requester", orgId: "org_comment_mentions", role: "member" }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/session", () => ({ readSession: async () => ({ ...session }) }));

const connection = postgres(requireTestDatabase(process.env.DATABASE_URL).url, {
  max: 2,
  prepare: false,
  onnotice: () => {},
});
const NAMES: Record<string, string> = {
  [ADMIN]: "Ada Admin",
  [REQUESTER]: "Rae Requester",
  [MEMBER]: "Mina Member",
  [VIEWER]: "Vera Viewer",
  [GUEST]: "Gita Guest",
  [OTHER_GUEST]: "Otto Guest",
  [OUTSIDER]: "Omar Outsider",
};

beforeAll(async () => {
  await connection`insert into organizations(id,name,slug) values (${ORG},'Comment mentions','comment-mentions')`;
  await connection`insert into organizations(id,name,slug) values (${OTHER_ORG},'Elsewhere','comment-mentions-other')`;
  for (const [id, name] of Object.entries(NAMES))
    await connection`insert into profiles(id,full_name,email) values (${id},${name},${id + "@example.test"})`;
});
beforeEach(async () => {
  await setMembers(ORG, ROLES);
  await setMembers(OTHER_ORG, { [OUTSIDER]: "member" });
});
afterAll(async () => {
  await connection`delete from organizations where id in (${ORG}, ${OTHER_ORG})`;
  await connection`delete from profiles where id in ${connection(Object.keys(NAMES))}`;
  await connection.end();
});

function as(userId: string) {
  session.userId = userId;
  session.orgId = ORG;
  session.role = ROLES[userId];
}
/** A Request `createdBy` filed (which subscribes them), optionally as a Guest submission. */
async function file(createdBy: string, guestSubmission = false) {
  const id = randomUUID();
  await db.insert(requests).values({
    id,
    orgId: ORG,
    title: "Export is hard to find",
    description: "Customers can't find where to export their invoices.",
    status: "open",
    createdBy,
    guestSubmission,
  });
  return id;
}
async function comment(userId: string, requestId: string, body: string) {
  const { addComment } = await import("./actions");
  as(userId);
  const form = new FormData();
  form.set("body", body);
  return addComment(requestId, form, { orgId: ORG });
}
/** The items about `requestId` in `userId`'s Inbox, as "kind by actor", oldest first. */
async function inbox(userId: string, requestId: string) {
  const rows = await connection<{ type: string; actor_id: string }[]>`
    select type::text, actor_id from notifications where user_id = ${userId} and request_id = ${requestId} order by created_at, id`;
  return rows.map((row) => `${row.type} by ${row.actor_id}`);
}
async function choose(userId: string, requestId: string, subscribed: boolean) {
  const { setRequestSubscription } = await import("./subscription-actions");
  as(userId);
  return setRequestSubscription(requestId, subscribed, { orgId: ORG });
}
/** Whether the Request page shows `userId` subscribed. */
async function subscribed(userId: string, requestId: string) {
  const { loadRequestDetail } = await import("@/lib/data/requests");
  const detail = await loadRequestDetail({ userId, orgId: ORG, role: ROLES[userId] }, requestId);
  if (!detail) throw new Error(`${userId} can't see ${requestId}`);
  return detail.request.subscribed;
}
/** Everyone with any item about `requestId`. */
async function anyoneNotified(requestId: string) {
  const rows = await connection<{ user_id: string }[]>`
    select distinct user_id from notifications where request_id = ${requestId} order by user_id`;
  return rows.map((row) => row.user_id);
}

describe("a mention", () => {
  it("gives the person one “mentioned you” item and no plain comment item", async () => {
    const id = await file(REQUESTER);
    expect(await comment(MEMBER, id, `${mentionToken(REQUESTER)} can you check this?`)).toMatchObject({
      success: true,
    });
    expect(await inbox(REQUESTER, id)).toEqual([`mentioned by ${MEMBER}`]);
  });

  it("reaches someone who had unsubscribed, and leaves them unsubscribed", async () => {
    const id = await file(REQUESTER);
    expect(await choose(REQUESTER, id, false)).toEqual({ success: true, subscribed: false });
    await comment(MEMBER, id, `Over to you ${mentionToken(REQUESTER)}`);
    expect(await inbox(REQUESTER, id)).toEqual([`mentioned by ${MEMBER}`]);
    expect(await subscribed(REQUESTER, id)).toBe(false);
    await comment(ADMIN, id, "A plain comment");
    expect(await inbox(REQUESTER, id)).toEqual([`mentioned by ${MEMBER}`]);
  });

  it("subscribes someone with no subscription yet, who then hears the rest of the conversation", async () => {
    const id = await file(REQUESTER);
    expect(await subscribed(ADMIN, id)).toBe(false);
    await comment(MEMBER, id, `${mentionToken(ADMIN)} thoughts?`);
    expect(await subscribed(ADMIN, id)).toBe(true);
    await comment(REQUESTER, id, "Replying to everyone");
    expect(await inbox(ADMIN, id)).toEqual([`mentioned by ${MEMBER}`, `comment_added by ${REQUESTER}`]);
  });

  it("reaches a Viewer, and a Guest on their own submission", async () => {
    const id = await file(GUEST, true);
    await comment(MEMBER, id, `${mentionToken(GUEST)} and ${mentionToken(VIEWER)}, one question`);
    expect(await inbox(GUEST, id)).toEqual([`mentioned by ${MEMBER}`]);
    expect(await inbox(VIEWER, id)).toEqual([`mentioned by ${MEMBER}`]);
  });

  // #661 (spec #660): the same rule as everyone else's, now that a Viewer can answer.
  it("subscribes a Viewer with no subscription yet, who then hears the replies", async () => {
    const id = await file(REQUESTER);
    await comment(MEMBER, id, `${mentionToken(VIEWER)} is this the report you read?`);
    expect(await subscribed(VIEWER, id)).toBe(true);
    await comment(REQUESTER, id, "Replying to everyone");
    expect(await inbox(VIEWER, id)).toEqual([`mentioned by ${MEMBER}`, `comment_added by ${REQUESTER}`]);
  });

  it("leaves a Viewer who unsubscribed unsubscribed", async () => {
    const id = await file(REQUESTER);
    expect(await choose(VIEWER, id, false)).toEqual({ success: true, subscribed: false });
    await comment(MEMBER, id, `${mentionToken(VIEWER)} one question`);
    expect(await inbox(VIEWER, id)).toEqual([`mentioned by ${MEMBER}`]);
    expect(await subscribed(VIEWER, id)).toBe(false);
  });

  it("about yourself makes no item", async () => {
    const id = await file(REQUESTER);
    await comment(MEMBER, id, "First");
    await comment(MEMBER, id, `Note to self ${mentionToken(MEMBER)}`);
    expect(await inbox(MEMBER, id)).toEqual([]);
    expect(await subscribed(MEMBER, id)).toBe(true);
  });
});

describe("a Viewer's comment", () => {
  // #661 (spec #660): a Viewer answers in the conversation and brings people in, like anyone who can see the Request.
  it("mentions anyone who can see the Request, who gets a “mentioned you” item, and subscribes the Viewer", async () => {
    const id = await file(REQUESTER);
    expect(await comment(VIEWER, id, `${mentionToken(ADMIN)} can you look at the numbers?`)).toMatchObject({
      success: true,
    });
    expect(await inbox(ADMIN, id)).toEqual([`mentioned by ${VIEWER}`]);
    expect(await inbox(REQUESTER, id)).toEqual([`comment_added by ${VIEWER}`]);
    expect(await subscribed(VIEWER, id)).toBe(true);
  });
});

describe("a forged mention", () => {
  it("of a Guest on someone else's Request, someone outside the workspace or a made-up id notifies no one", async () => {
    const id = await file(REQUESTER);
    expect(await choose(REQUESTER, id, false)).toEqual({ success: true, subscribed: false });
    const body = [OTHER_GUEST, OUTSIDER, "cm_nobody"].map(mentionToken).join(" ");
    expect(await comment(MEMBER, id, body)).toMatchObject({ success: true });
    expect(await anyoneNotified(id)).toEqual([]);
  });
});

describe("the Request page", () => {
  /** The names `reader`'s Request page gives each comment's mentions; a token without one shows as text. */
  async function shownMentions(reader: string, requestId: string) {
    const { loadRequestDetail } = await import("@/lib/data/requests");
    const detail = await loadRequestDetail({ userId: reader, orgId: ORG, role: ROLES[reader] }, requestId);
    return detail?.comments.map((item) => item.mentions);
  }

  it("names each mention by the person's current name, after a rename too", async () => {
    const id = await file(REQUESTER);
    await comment(ADMIN, id, `${mentionToken(MEMBER)} please look`);
    expect(await shownMentions(REQUESTER, id)).toEqual([{ [MEMBER]: "Mina Member" }]);
    await connection`update profiles set full_name = 'Mina Moreno' where id = ${MEMBER}`;
    try {
      expect(await shownMentions(VIEWER, id)).toEqual([{ [MEMBER]: "Mina Moreno" }]);
    } finally {
      await connection`update profiles set full_name = ${NAMES[MEMBER]} where id = ${MEMBER}`;
    }
  });

  it("names no one a forged token carries, so it shows as text", async () => {
    const id = await file(GUEST, true);
    const body = [GUEST, OTHER_GUEST, OUTSIDER, "cm_nobody"].map(mentionToken).join(" ");
    await comment(MEMBER, id, body);
    expect(await shownMentions(GUEST, id)).toEqual([{ [GUEST]: "Gita Guest" }]);
  });
});

describe("the @ picker's people", () => {
  async function people(reader: string, requestId: string) {
    const { loadMentionPeople } = await import("./mention-actions");
    as(reader);
    return loadMentionPeople(requestId, { orgId: ORG });
  }
  const everyone = [
    { id: ADMIN, name: "Ada Admin" },
    { id: MEMBER, name: "Mina Member" },
    { id: REQUESTER, name: "Rae Requester" },
    { id: VIEWER, name: "Vera Viewer" },
  ];

  it("are exactly the people who can see the Request, by name, the Guest only on their own submission", async () => {
    const theirs = await file(GUEST, true);
    const withGuest = [everyone[0], { id: GUEST, name: "Gita Guest" }, ...everyone.slice(1)];
    expect(await people(MEMBER, theirs)).toEqual({ people: withGuest });
    expect(await people(GUEST, theirs)).toEqual({ people: withGuest });
    expect(await people(ADMIN, await file(REQUESTER))).toEqual({ people: everyone });
  });

  // #661: a Viewer has the comment box, so the picker serves them too.
  it("are served to a Viewer", async () => {
    expect(await people(VIEWER, await file(REQUESTER))).toEqual({ people: everyone });
  });

  it("are refused for a Request the reader can't see", async () => {
    expect(await people(GUEST, await file(REQUESTER))).toEqual({ error: "Couldn’t load people. Try again." });
  });
});
