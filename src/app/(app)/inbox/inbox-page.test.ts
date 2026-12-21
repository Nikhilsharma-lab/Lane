/**
 * #204 / #205: the Inbox page as the server renders it, with notifications and Requests read from the real test database. The
 * session's workspace and role are faked; everything below the page (loader, read model, view) is real.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ToastStackProvider } from "@/components/arc/toast-stack/toast-stack";
import { AppProviders } from "@/test/app-providers";
import { requireTestDatabase } from "@/test/test-database";

const ORG = "org_inbox_page";
const MEMBER = "user_inbox_page_member",
  READER = "user_inbox_page_reader",
  VIEWER = "user_inbox_page_viewer",
  ACTOR = "user_inbox_page_actor";
const session = vi.hoisted(() => ({ userId: "", role: "member" as "admin" | "member" | "viewer" }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/ensure-workspace", () => ({
  getMember: async () => ({ userId: session.userId, orgId: ORG, role: session.role }),
  getWorkspace: async () => ({
    userId: session.userId,
    orgId: ORG,
    role: session.role,
    profileRole: "pm",
    fullName: "Pat",
    email: "pat@example.test",
    workspaceName: "Inbox page",
  }),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
  usePathname: () => "/inbox",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const open = async (userId: string, role: typeof session.role, query: { item?: string } = {}) => {
  Object.assign(session, { userId, role });
  const { default: InboxPage } = await import("./page");
  return renderToStaticMarkup(
    createElement(
      ToastStackProvider,
      null,
      createElement(AppProviders, { orgId: ORG }, await InboxPage({ searchParams: Promise.resolve(query) })),
    ),
  );
};
const items = (html: string) =>
  [...html.matchAll(/data-inbox-item="[^"]+"[^>]*>[\s\S]*?aria-label="([^"]+)"/g)].map((match) => match[1]);

let connection: ReturnType<typeof postgres>;
beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL!);
  requireTestDatabase(process.env.DATABASE_URL);
  connection = postgres(url.toString(), { max: 1, prepare: false });
  await connection`insert into organizations (id,name,slug) values (${ORG},'Inbox page','inbox-page')`;
  for (const [id, name] of [
    [MEMBER, "Morgan"],
    [READER, "Gale"],
    [ACTOR, "Priya Shah"],
  ])
    await connection`insert into profiles (id,full_name,email) values (${id},${name},${id + "@example.test"})`;
  const [mine] =
    await connection`insert into requests (org_id,title,description,created_by,reframed_problem) values (${ORG},'Checkout copy','Fixture',${MEMBER},'Customers cannot find the delivery date') returning id, request_number`;
  const [form] =
    await connection`insert into requests (org_id,title,description,created_by,reframed_problem) values (${ORG},'Contact form','Fixture',${MEMBER},'Visitors give up on the contact form') returning id, request_number`;
  await connection`insert into notifications (user_id,org_id,type,request_id,actor_id,read_at,created_at) values
    (${MEMBER},${ORG},'comment_added',${mine.id},${ACTOR},null,'2026-10-25T09:00:00Z'),
    (${MEMBER},${ORG},'request_done',${mine.id},${ACTOR},'2026-10-25T09:30:00Z','2026-10-25T09:10:00Z'),
    (${MEMBER},${ORG},'review_requested',${mine.id},${ACTOR},null,'2026-10-25T09:20:00Z'),
    (${MEMBER},${ORG},'invite_accepted',null,${ACTOR},null,'2026-10-25T09:40:00Z'),
    (${READER},${ORG},'request_picked_up',${form.id},${ACTOR},null,'2026-10-25T09:00:00Z'),
    (${READER},${ORG},'comment_added',${mine.id},${ACTOR},null,'2026-10-25T09:05:00Z'),
    (${READER},${ORG},'invite_accepted',null,${ACTOR},null,'2026-10-25T09:06:00Z')`;
  // Done long ago and never released: one Record the release for its Requester.
  const [done] =
    await connection`insert into requests (org_id,title,description,created_by,reframed_problem,status,done_at) values (${ORG},'Checkout total','Fixture',${MEMBER},'Checkout total is unclear','done','2026-01-05T09:00:00Z') returning request_number`;
  codes.done = `LAN-${done.request_number}`;
  codes.mine = `LAN-${mine.request_number}`;
  codes.form = `LAN-${form.request_number}`;
});
const codes = { mine: "", form: "", done: "" };
afterAll(async () => {
  await connection`delete from organizations where id = ${ORG}`;
  await connection`delete from profiles where id in (${MEMBER}, ${READER}, ${ACTOR})`;
  await connection.end();
});

describe("the Inbox page", () => {
  it("lists a Member's unread For-your-information items, newest first, under the Inbox heading", async () => {
    const html = await open(MEMBER, "member");
    expect(html).toMatch(/<h1[^>]*>Inbox<\/h1>/);
    expect(html).toContain(">For your information</h2>");
    expect(items(html)).toEqual([
      `${codes.done} · Checkout total, Still Done. Record the release once it is live`,
      "Priya Shah accepted your invite, unread",
      `${codes.mine} · Checkout copy, Priya Shah commented, unread`,
    ]);
    expect(html).toContain(">Mark all read<");
  });

  // #666 (spec #660): everyone sees every Request, so nobody's For your information is narrowed.
  it("shows a Viewer every item addressed to them, about anyone's Request or none, and no Needs you", async () => {
    const html = await open(READER, "viewer");
    expect(items(html)).toEqual([
      "Priya Shah accepted your invite, unread",
      `${codes.mine} · Checkout copy, Priya Shah commented, unread`,
      `${codes.form} · Contact form, Priya Shah picked it up, unread`,
    ]);
    expect(html).not.toContain(">Needs you</h2>");
  });

  it("lists what needs a Member above their updates, worked out from their Requests", async () => {
    const html = await open(MEMBER, "member");
    expect(html).toMatch(/<h2[^>]*id="inbox-needs-you"[^>]*>Needs you<\/h2>/);
    expect(html).toContain(
      `aria-label="${codes.done} · Checkout total, Still Done. Record the release once it is live"`,
    );
    expect(html).toContain('aria-label="1 needs you"');
  });

  // #284: the address keeps the open item, so coming back to it (a reload, or Back to a page read afresh) finds it,
  // read, in its place, though a read item has otherwise cleared.
  it("keeps the item the address names, read, and no other read item", async () => {
    const [done] =
      await connection`select id from notifications where org_id = ${ORG} and user_id = ${MEMBER} and type = 'request_done'`;
    expect(items(await open(MEMBER, "member", { item: done.id }))).toContain(
      `${codes.mine} · Checkout copy, Priya Shah marked it Done`,
    );
    expect(items(await open(MEMBER, "member"))).not.toContain(
      `${codes.mine} · Checkout copy, Priya Shah marked it Done`,
    );
    const [readersOwn] =
      await connection`select id from notifications where org_id = ${ORG} and user_id = ${READER} and type = 'comment_added'`;
    // Never someone else's item.
    expect(items(await open(MEMBER, "member", { item: readersOwn.id }))).not.toContain(
      `${codes.mine} · Checkout copy, Priya Shah commented`,
    );
  });

  // #284 (#235 item 1): a Concern names its Reviewer by their sign-in name, not the name they were picked by.
  it("names the Reviewer who raised a Concern by their sign-in name", async () => {
    const [request] =
      await connection`insert into requests (org_id,title,description,created_by) values (${ORG},'Concern copy','Fixture',${MEMBER}) returning id`;
    const reviewer = {
      id: "8f6d1c3e-5b2a-4c1d-9e7f-0a1b2c3d4e5f",
      nominee: { kind: "member", userId: ACTOR },
      displayNameAtSelection: "Priya",
      addedBy: MEMBER,
      note: "",
      decision: { kind: "concern", actorId: ACTOR, at: "2026-10-25T09:50:00.000Z", reason: "The date is wrong" },
    };
    await connection`insert into request_agreements (request_id,org_id,reviewers) values (${request.id},${ORG},${connection.json([reviewer])})`;
    try {
      expect(await open(MEMBER, "member")).toContain("Priya Shah raised a concern");
    } finally {
      await connection`delete from requests where id = ${request.id}`;
    }
  });

  // Every role has Settings → Notifications (#624), so the strip leads all three there, once.
  it("leads Admins, Members and Viewers to Choose what reaches you", async () => {
    const link =
      /<a[^>]*href="\/settings\/profile\?section=notifications"[^>]*>[^<]*(<svg[\s\S]*?<\/svg>)?Choose what reaches you<\/a>/g;
    for (const [userId, role] of [
      [MEMBER, "admin"],
      [MEMBER, "member"],
      [VIEWER, "viewer"],
    ] as const)
      expect((await open(userId, role)).match(link), role).toHaveLength(1);
  });

  it("tells a Viewer with nothing to read what shows here: mentions and their subscribed Requests", async () => {
    const html = await open(VIEWER, "viewer");
    expect(html).toContain("You’re all caught up");
    expect(html).toContain(
      "Mentions of you show here until you read them, and so does what happens on Requests you’re subscribed to.",
    );
  });

  it("says so once everything is read and nothing needs the Member", async () => {
    await connection`update notifications set read_at = now() where org_id = ${ORG} and user_id = ${MEMBER}`;
    const reading = await open(MEMBER, "member");
    expect(items(reading)).toEqual([`${codes.done} · Checkout total, Still Done. Record the release once it is live`]);
    expect(reading).toContain("Nothing new to read.");
    expect(reading).not.toContain(">Mark all read<");
    // Undo Done: the work is no longer Done, so Record the release clears itself.
    await connection`update requests set status = 'in_progress' where org_id = ${ORG} and title = 'Checkout total'`;
    const html = await open(MEMBER, "member");
    expect(items(html)).toEqual([]);
    // #284 (C26): both sections empty is one message.
    expect(html).toContain("Nothing needs you, and nothing new");
    expect(html).toContain(
      "Reviews, Concerns, mentions and Requests handed to you show here, and so does what happens on Requests you’re subscribed to.",
    );
    expect(html).not.toContain("Nothing needs you right now.");
  });
});
