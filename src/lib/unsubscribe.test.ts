/**
 * #625 seam 1 (spec #620, "Unsubscribing"): an email's turn-off link. Confirming on the page, or the mail app's
 * one-click POST, sets Where to Off for the token's workspace only, by the same rule as switching Allow notifications
 * off. Opening the link changes nothing. The person and workspace come from the server-signed token, never a session.
 * Real database, no session.
 */
import postgres from "postgres";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MotionFeatures } from "@/components/motion/motion-features";
import { markupWords, withoutHidden } from "@/test/exposed-markup";
import { addMembers, removeMember } from "@/test/member-fixtures";
import { requireTestDatabase } from "@/test/test-database";

const ORG = "org_unsubscribe";
const OTHER = "org_unsubscribe_other";
const PERSON = "unsubscribe_person";
const APP = "https://lane.example.test";
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/session", () => ({ readSession: async () => null }));

const url = new URL(process.env.DATABASE_URL!);
requireTestDatabase(process.env.DATABASE_URL);
const connection = postgres(url.toString(), { max: 1, prepare: false, onnotice: () => {} });

beforeAll(async () => {
  await connection`insert into organizations(id,name,slug) values (${ORG},'Acme Design','unsubscribe'), (${OTHER},'Other Studio','unsubscribe-other')`;
});
beforeEach(async () => {
  vi.stubEnv("BETTER_AUTH_SECRET", "made-up-unsubscribe-test-secret-of-32-characters");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", APP);
  await addMembers(ORG, { [PERSON]: "member" });
  await addMembers(OTHER, { [PERSON]: "member" });
  await connection`delete from delivery_preferences where org_id in (${ORG}, ${OTHER})`;
});
afterEach(() => {
  vi.unstubAllEnvs();
});
afterAll(async () => {
  await connection`delete from organizations where id in (${ORG}, ${OTHER})`;
  await connection`delete from profiles where id = ${PERSON}`;
  await connection.end();
});

const links = async (orgId = ORG) => (await import("./unsubscribe")).unsubscribeLinks({ orgId, userId: PERSON });
const tokenOf = (address: string) => new URL(address).searchParams.get("token")!;
const saved = () =>
  connection`select org_id, channel, return_channel, all_activity from delivery_preferences where user_id = ${PERSON} order by org_id`;

describe("confirming on the page", () => {
  it("sets Off for the token's workspace only, keeping the return channel and the other workspace", async () => {
    await connection`insert into delivery_preferences(org_id,user_id,channel,return_channel,all_activity) values (${ORG},${PERSON},'email','email',true), (${OTHER},${PERSON},'email','email',false)`;
    const { turnOffNotifications } = await import("@/app/(auth)/unsubscribe/actions");

    expect(await turnOffNotifications({ token: tokenOf((await links()).page) })).toEqual({
      screen: "done",
      workspace: "Acme Design",
      address: `${PERSON}@example.test`,
      slack: false,
    });
    expect(await saved()).toEqual([
      { org_id: ORG, channel: "off", return_channel: "email", all_activity: true },
      { org_id: OTHER, channel: "email", return_channel: "email", all_activity: false },
    ]);
  });
});

/** The page as a browser opens it: a GET of `/unsubscribe?token=…`, rendered to its words. */
async function openPage(address: string) {
  const page = (await import("@/app/(auth)/unsubscribe/page")).default;
  const token = new URL(address).searchParams.get("token") ?? undefined;
  const html = renderToStaticMarkup(
    createElement(MotionFeatures, null, await page({ searchParams: Promise.resolve({ token }) })),
  );
  return markupWords(withoutHidden(html));
}

describe("opening the link", () => {
  it("changes nothing, however often the page or the one-click address is opened", async () => {
    await connection`insert into delivery_preferences(org_id,user_id,channel,return_channel) values (${OTHER},${PERSON},'email','email')`;
    const before = await saved();
    const { page, oneClick: address } = await links();
    const { GET } = await import("@/app/api/unsubscribe/route");

    for (let open = 0; open < 3; open++) {
      expect(await openPage(page)).toContain("Turn off notifications from Acme Design?");
      const followed = GET(new Request(address));
      expect(followed.status).toBe(303);
      expect(followed.headers.get("location")).toBe(page);
    }
    expect(await saved()).toEqual(before);
  });
});

/** A real link's token with its payload swapped for another workspace, keeping the original signature. */
async function forged() {
  const [, signature] = tokenOf((await links()).page).split(".");
  const body = Buffer.from(JSON.stringify({ orgId: OTHER, userId: PERSON })).toString("base64url");
  return `${body}.${signature}`;
}

describe("a link that doesn't work", () => {
  const BROKEN = "This link doesn’t work Sign in to Lane to change your notifications in Settings.";
  const tokens: [string, () => Promise<string | undefined>][] = [
    ["a forged workspace", forged],
    ["a damaged signature", async () => `${tokenOf((await links()).page).slice(0, -2)}xx`],
    ["a damaged payload", async () => `Z${tokenOf((await links()).page).slice(1)}`],
    [
      "one signed with another secret",
      async () =>
        tokenOf(
          (await import("./unsubscribe")).unsubscribeLinks(
            { orgId: ORG, userId: PERSON },
            { appUrl: APP, secret: "another-secret-entirely" },
          ).page,
        ),
    ],
    ["no dot", async () => "not-a-token"],
    ["too many parts", async () => "a.b.c"],
    ["an empty token", async () => ""],
    ["no token", async () => undefined],
  ];

  it.each(tokens)("changes nothing and says so, for %s", async (_, token) => {
    await connection`insert into delivery_preferences(org_id,user_id,channel,return_channel) values (${ORG},${PERSON},'email','email'), (${OTHER},${PERSON},'email','email')`;
    const before = await saved();
    const given = await token();
    const address = `${APP}/unsubscribe${given === undefined ? "" : `?token=${given}`}`;
    const { turnOffNotifications } = await import("@/app/(auth)/unsubscribe/actions");

    expect(await openPage(address)).toContain(BROKEN);
    expect(await turnOffNotifications({ token: given as string })).toEqual({ screen: "broken" });
    expect((await oneClick(address.replace("/unsubscribe", "/api/unsubscribe"))).status).toBe(400);
    expect(await saved()).toEqual(before);
  });
});

describe("someone no longer in the workspace", () => {
  it("is told so, and nothing is saved for a workspace they left", async () => {
    const { page, oneClick: address } = await links();
    await removeMember(ORG, PERSON);
    const { turnOffNotifications } = await import("@/app/(auth)/unsubscribe/actions");

    expect(await openPage(page)).toContain(
      "You’re no longer in Acme Design Lane sends you nothing about its Requests.",
    );
    expect(await turnOffNotifications({ token: tokenOf(page) })).toEqual({ screen: "left", workspace: "Acme Design" });
    expect((await oneClick(address)).status).toBe(200);
    expect(await saved()).toEqual([]);
  });
});

const oneClick = async (address: string, init: RequestInit = {}) =>
  (await import("@/app/api/unsubscribe/route")).POST(
    new Request(address, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "List-Unsubscribe=One-Click",
      ...init,
    }),
  );

describe("the mail app's one-click unsubscribe", () => {
  it("POSTs to the List-Unsubscribe address and sets Off for that workspace only, with no page and no session", async () => {
    await connection`insert into delivery_preferences(org_id,user_id,channel,return_channel) values (${ORG},${PERSON},'slack','slack')`;
    const { headers, oneClick: address } = await links();
    expect(headers).toEqual({
      "List-Unsubscribe": `<${address}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    });
    expect(address.startsWith(`${APP}/api/unsubscribe?token=`)).toBe(true);

    const response = await oneClick(address);

    expect(response.status).toBe(200);
    expect(await saved()).toEqual([{ org_id: ORG, channel: "off", return_channel: "slack", all_activity: null }]);
  });
});
