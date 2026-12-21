/**
 * #624 seam 1 (spec #620): Settings → Notifications. Each person, in each workspace, saves Allow notifications, Send
 * to and All activity, one action per change; every role has the page. Slack DM is covered with Slack connected in
 * slack-actions.test.ts. Identity and role come from the session through the shared guards. Real database, member
 * rows for when each person joined, faked session seam.
 */
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { WORKSPACE_ROLES, type WorkspacePermission } from "@/lib/role-rules";
import { addMembers } from "@/test/member-fixtures";
import { requireTestDatabase } from "@/test/test-database";

const ORG = "org_notification_actions";
const OTHER = "org_notification_actions_other";
const PEOPLE = {
  admin: "notification_actions_admin",
  member: "notification_actions_member",
  viewer: "notification_actions_viewer",
} as const;
const ROLES = WORKSPACE_ROLES;
const JOINED = new Date("2026-11-20T09:00:00Z");
const LATER = new Date("2026-12-14T10:00:00Z");
const session = vi.hoisted(() => ({
  userId: "notification_actions_member" as string | null,
  orgId: "org_notification_actions",
  role: "member",
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/session", () => ({ readSession: async () => (session.userId ? { ...session } : null) }));

const url = new URL(process.env.DATABASE_URL!);
requireTestDatabase(process.env.DATABASE_URL);
const connection = postgres(url.toString(), { max: 1, prepare: false, onnotice: () => {} });

beforeAll(async () => {
  await connection`insert into organizations(id,name,slug) values (${ORG},'Notifications','notification-actions'), (${OTHER},'Other','notification-actions-other')`;
  for (const role of ROLES) {
    await addMembers(ORG, { [PEOPLE[role]]: role });
    await addMembers(OTHER, { [PEOPLE[role]]: role });
  }
  await connection`update member set created_at = ${JOINED} where organization_id in (${ORG}, ${OTHER})`;
});
beforeEach(async () => {
  await connection`delete from delivery_preferences where org_id in (${ORG}, ${OTHER})`;
});
afterEach(() => {
  vi.useRealTimers();
  Object.assign(session, { userId: PEOPLE.member, orgId: ORG, role: "member" });
});
afterAll(async () => {
  await connection`delete from organizations where id in (${ORG}, ${OTHER})`;
  await connection`delete from profiles where id in ${connection(Object.values(PEOPLE))}`;
  await connection.end();
});

const actions = () => import("./notification-actions");
const as = (role: WorkspacePermission) => Object.assign(session, { userId: PEOPLE[role], role });
const settingsOf = async (role: WorkspacePermission, orgId = ORG) =>
  (await import("@/lib/delivery-preferences")).readNotificationSettings({ orgId, userId: PEOPLE[role], role });
const at = (date: Date) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(date);
};

describe("Settings → Notifications, for every role", () => {
  // #666 (spec #660): All activity starts off for everyone.
  it.each(ROLES)("starts a %s at the defaults: on, by email, All activity off, since they joined", async (role) => {
    expect(await settingsOf(role)).toEqual({
      where: "email",
      returnChannel: "email",
      allActivity: false,
      slackConnected: false,
      notificationsOnSince: JOINED,
      allActivityOnSince: JOINED,
    });
  });

  it.each(ROLES)("saves a %s's three settings in this workspace only", async (role) => {
    as(role);
    const { allowNotifications, chooseAllActivity, chooseNotificationChannel } = await actions();
    expect(await chooseAllActivity({ on: true }, { orgId: ORG })).toEqual({ success: true });
    expect(await allowNotifications({ allowed: false }, { orgId: ORG })).toEqual({ success: true });
    expect(await settingsOf(role)).toMatchObject({ where: "off", allActivity: true });
    expect(await allowNotifications({ allowed: true }, { orgId: ORG })).toEqual({ success: true });
    expect(await chooseNotificationChannel({ channel: "email" }, { orgId: ORG })).toEqual({ success: true });
    expect(await settingsOf(role)).toMatchObject({ where: "email", allActivity: true });
    expect(await settingsOf(role, OTHER)).toMatchObject({ where: "email", allActivity: false });
    expect(await connection`select count(*)::int as n from delivery_preferences where org_id = ${OTHER}`).toEqual([
      { n: 0 },
    ]);
  });

  it("turns notifications back on to the last channel, with All activity as it was", async () => {
    const { allowNotifications, chooseAllActivity } = await actions();
    await chooseAllActivity({ on: true }, { orgId: ORG });
    await allowNotifications({ allowed: false }, { orgId: ORG });
    expect(await settingsOf("member")).toMatchObject({ where: "off", returnChannel: "email", allActivity: true });
    await allowNotifications({ allowed: true }, { orgId: ORG });
    expect(await settingsOf("member")).toMatchObject({ where: "email", allActivity: true });
  });

  it("dates turning notifications on, and All activity on, from the change; turning either off keeps the date", async () => {
    const { allowNotifications, chooseAllActivity } = await actions();
    at(LATER);
    await allowNotifications({ allowed: false }, { orgId: ORG });
    await chooseAllActivity({ on: false }, { orgId: ORG });
    expect(await settingsOf("member")).toMatchObject({ notificationsOnSince: JOINED, allActivityOnSince: JOINED });
    await allowNotifications({ allowed: true }, { orgId: ORG });
    await chooseAllActivity({ on: true }, { orgId: ORG });
    expect(await settingsOf("member")).toMatchObject({ notificationsOnSince: LATER, allActivityOnSince: LATER });
    // Already on: nothing is turned on again, so the dates stay.
    at(new Date("2026-12-15T10:00:00Z"));
    await allowNotifications({ allowed: true }, { orgId: ORG });
    await chooseAllActivity({ on: true }, { orgId: ORG });
    expect(await settingsOf("member")).toMatchObject({ notificationsOnSince: LATER, allActivityOnSince: LATER });
  });

  it.each(ROLES)("keeps the All activity a %s saved, on or off", async (role) => {
    as(role);
    const { chooseAllActivity } = await actions();
    await chooseAllActivity({ on: true }, { orgId: ORG });
    expect(await settingsOf(role)).toMatchObject({ allActivity: true });
    await chooseAllActivity({ on: false }, { orgId: ORG });
    expect(await settingsOf(role)).toMatchObject({ allActivity: false });
  });

  it("refuses Slack DM while Slack isn't connected, and anything that isn't a setting", async () => {
    const { allowNotifications, chooseAllActivity, chooseNotificationChannel } = await actions();
    expect(await chooseNotificationChannel({ channel: "slack" }, { orgId: ORG })).toEqual({
      error: "Slack isn’t connected to this workspace. Ask an Admin to connect Slack.",
    });
    expect(await chooseNotificationChannel({ channel: "off" } as never, { orgId: ORG })).toEqual({
      error: "Choose Email or Slack DM.",
    });
    expect(await allowNotifications({ allowed: "no" } as never, { orgId: ORG })).toMatchObject({
      error: expect.any(String),
    });
    expect(await chooseAllActivity({} as never, { orgId: ORG })).toMatchObject({ error: expect.any(String) });
    expect(await connection`select count(*)::int as n from delivery_preferences where org_id = ${ORG}`).toEqual([
      { n: 0 },
    ]);
  });

  it("refuses a workspace that isn't the session's, and a signed-out caller", async () => {
    const { allowNotifications } = await actions();
    expect(await allowNotifications({ allowed: false }, { orgId: OTHER })).toMatchObject({ error: expect.any(String) });
    session.userId = null;
    expect(await allowNotifications({ allowed: false }, { orgId: ORG })).toMatchObject({ error: expect.any(String) });
    expect(await settingsOf("member", OTHER)).toMatchObject({ where: "email" });
    expect(await settingsOf("member")).toMatchObject({ where: "email" });
  });
});
