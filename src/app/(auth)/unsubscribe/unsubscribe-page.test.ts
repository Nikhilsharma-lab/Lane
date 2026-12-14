/**
 * #625 (spec #620, "Unsubscribing"): `/unsubscribe` opened from a real link on a local lane_test database, signed out
 * and signed in (as the link's person, and as someone else), with Slack connected to the workspace or not. The
 * session never changes what the page says or whom Turn off notifications acts for: only the link's token does.
 */
import { randomBytes } from "node:crypto";
import postgres from "postgres";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MotionFeatures } from "@/components/motion/motion-features";
import type { Session } from "@/lib/session";
import { markupWords, withoutHidden } from "@/test/exposed-markup";
import { addMembers } from "@/test/member-fixtures";
import { requireTestDatabase } from "@/test/test-database";
import { turnOffNotifications } from "./actions";
import UnsubscribePage from "./page";

const ORG = "org_unsubscribe_page";
const PERSON = "unsubscribe_page_person";
const SOMEONE = "unsubscribe_page_someone";
const visit = vi.hoisted(() => ({ session: null as Session | null }));
vi.mock("@/lib/session", () => ({ readSession: async () => visit.session }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

requireTestDatabase(process.env.DATABASE_URL);
const connection = postgres(process.env.DATABASE_URL!, { max: 1, prepare: false, onnotice: () => {} });

const VISITS: [string, Session | null][] = [
  ["signed out", null],
  ["signed in as the link's person", { userId: PERSON, orgId: ORG, role: "member" }],
  ["signed in as someone else", { userId: SOMEONE, orgId: ORG, role: "admin" }],
];
const STILL_SENDS = "Your Inbox in Lane still shows everything, and sign-in codes and invitations still come by email.";

beforeAll(async () => {
  await connection`insert into organizations(id,name,slug) values (${ORG},'Acme Design','unsubscribe-page')`;
  await addMembers(ORG, { [PERSON]: "member", [SOMEONE]: "admin" });
});
beforeEach(async () => {
  vi.stubEnv("BETTER_AUTH_SECRET", "made-up-unsubscribe-page-secret-of-32-characters");
  await connection`delete from delivery_preferences where org_id = ${ORG}`;
});
afterEach(async () => {
  vi.unstubAllEnvs();
  visit.session = null;
  await connection`delete from slack_connections where org_id = ${ORG}`;
});
afterAll(async () => {
  await connection`delete from organizations where id = ${ORG}`;
  await connection`delete from profiles where id in (${PERSON}, ${SOMEONE})`;
  await connection.end();
});

const tokenFor = async (userId = PERSON) =>
  new URL((await import("@/lib/unsubscribe")).unsubscribeLinks({ orgId: ORG, userId }).page).searchParams.get("token")!;
async function open(token: string) {
  const html = renderToStaticMarkup(
    createElement(MotionFeatures, null, await UnsubscribePage({ searchParams: Promise.resolve({ token }) })),
  );
  return markupWords(withoutHidden(/<section\b[^>]*>([\s\S]*)<\/section>/.exec(html)?.[1] ?? ""));
}
function connectSlack() {
  vi.stubEnv("LANE_SLACK_DELIVERY", "1");
  vi.stubEnv("SLACK_CLIENT_ID", "111.222");
  vi.stubEnv("SLACK_CLIENT_SECRET", "client-secret");
  vi.stubEnv("LANE_SLACK_TOKEN_KEY", randomBytes(32).toString("base64"));
  return connection`insert into slack_connections(org_id,team_id,team_name,token_ciphertext,connected_by) values (${ORG},'T1','Acme Slack','v1:a:b:c',${SOMEONE})`;
}
const channels = () => connection`select user_id, channel from delivery_preferences where org_id = ${ORG}`;

describe.each(VISITS)("the page, %s", (_, session) => {
  beforeEach(() => {
    visit.session = session;
  });

  it("asks first, with no Slack clause while Slack isn't connected", async () => {
    expect(await open(await tokenFor())).toBe(
      `Turn off notifications from Acme Design? Lane will stop emailing ${PERSON}@example.test about Requests in Acme Design. ${STILL_SENDS} Turn off notifications Choose what to get instead`,
    );
  });

  it("adds the Slack clause while Slack is connected", async () => {
    await connectSlack();
    expect(await open(await tokenFor())).toContain(
      `Lane will stop emailing ${PERSON}@example.test about Requests in Acme Design, and stop sending you Slack messages about them. ${STILL_SENDS}`,
    );
  });

  it("turns off the link's person only, and says it's done", async () => {
    expect(await turnOffNotifications({ token: await tokenFor() })).toEqual({
      screen: "done",
      workspace: "Acme Design",
      address: `${PERSON}@example.test`,
      slack: false,
    });
    expect(await channels()).toEqual([{ user_id: PERSON, channel: "off" }]);
  });
});
