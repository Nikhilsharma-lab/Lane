/**
 * #626: GET /api/inbox/digest, the email digest job. It refuses every call while CRON_SECRET is unset and any call
 * without that secret; with it, it sends every due digest once. Email stays switched off here, so the recording
 * stand-in sends nothing and the log records "would send". Nothing schedules it yet (#628 does), and the daily job
 * it replaces is gone. Real database and member rows, no session.
 */
import { readFile } from "node:fs/promises";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { addMembers } from "@/test/member-fixtures";
import { requireTestDatabase } from "@/test/test-database";

const ORG = "org_inbox_digest_route";
const OTHER_ORG = "org_inbox_digest_route_other";
const AUTHOR = "digest_route_author";
/** One person per role, each mentioned in a comment a while ago. */
const ROLES = {
  digest_route_admin: "admin",
  digest_route_member: "member",
  digest_route_guest: "guest",
  digest_route_viewer: "viewer",
  digest_route_unknown: "owner",
};
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: vi.fn() }));
vi.mock("@/lib/session", () => ({ readSession: vi.fn(async () => null) }));

const url = new URL(process.env.DATABASE_URL!);
requireTestDatabase(process.env.DATABASE_URL);
const connection = postgres(url.toString(), { max: 1, prepare: false, onnotice: () => {} });

beforeAll(async () => {
  await connection`insert into organizations(id,name,slug) values (${ORG},'Digest','inbox-digest-route'), (${OTHER_ORG},'Digest elsewhere','inbox-digest-route-other')`;
  await addMembers(ORG, { [AUTHOR]: "admin", ...ROLES });
  // A member only of another workspace is nobody here.
  await addMembers(OTHER_ORG, { digest_route_elsewhere: "admin" });
  await connection`update member set created_at = now() - interval '1 day' where organization_id in (${ORG}, ${OTHER_ORG})`;
  // The Guest's own submission, so the Guest can see it and its comment.
  const [{ id }] =
    await connection`insert into requests(org_id,title,description,created_by) values (${ORG},'Search filters keep resetting','Fixture','digest_route_guest') returning id`;
  await connection`insert into comments(request_id,author_id,body,created_at) values (${id},${AUTHOR},'Have a look',now() - interval '10 minutes')`;
  for (const userId of [...Object.keys(ROLES), "digest_route_elsewhere"])
    await connection`insert into notifications(user_id,org_id,type,request_id,actor_id,created_at) values (${userId},${ORG},'mentioned',${id},${AUTHOR},now() - interval '10 minutes')`;
});
afterEach(() => vi.unstubAllEnvs());
afterAll(async () => {
  await connection`delete from organizations where id in (${ORG}, ${OTHER_ORG})`;
  await connection`delete from profiles where starts_with(id, 'digest_route_')`;
  await connection.end();
});

const call = async (authorization?: string) => {
  const { GET } = await import("./route");
  return GET(new Request("http://lane.test/api/inbox/digest", { headers: authorization ? { authorization } : {} }));
};
const logged = () => connection`select user_id, outcome from delivery_log where org_id = ${ORG} order by user_id`;

describe("the email digest job", () => {
  it("refuses every call while no secret is set", async () => {
    vi.stubEnv("CRON_SECRET", "");
    const response = await call("Bearer anything");
    expect(response.status).toBe(503);
    expect(await logged()).toEqual([]);
  });

  it("refuses a call without the secret", async () => {
    vi.stubEnv("CRON_SECRET", "digest-secret");
    expect((await call()).status).toBe(401);
    expect((await call("Bearer wrong-secret")).status).toBe(401);
    expect(await logged()).toEqual([]);
  });

  it("sends each due digest with the secret, once however often it is called, and reports totals only", async () => {
    vi.stubEnv("CRON_SECRET", "digest-secret");
    vi.stubEnv("LANE_EMAIL_DELIVERY", "");
    vi.stubEnv("BETTER_AUTH_SECRET", "made-up-digest-route-secret-of-32-characters");
    const first = await call("Bearer digest-secret");
    expect(first.status).toBe(200);
    expect(first.headers.get("cache-control")).toContain("no-store");
    const body = await first.json();
    expect(Object.keys(body).sort()).toEqual(["failed", "sent", "skipped"]);
    expect(body.sent).toBeGreaterThanOrEqual(3);
    const once = await logged();
    await call("Bearer digest-secret");
    expect(await logged()).toEqual(once);
  });

  // #663 (spec #660): the fixtures' leftover Guest holds a role Lane doesn't know now, so it gets nothing.
  it("reaches all three roles, never a role Lane doesn't know, a leftover Guest included, or someone who isn't a member", async () => {
    expect(await logged()).toEqual(
      ["digest_route_admin", "digest_route_member", "digest_route_viewer"].map((user_id) => ({
        user_id,
        outcome: "would_send",
      })),
    );
  });

  it("isn't scheduled yet (#628 adds it after Vercel Pro), and the daily job's schedule is gone", async () => {
    const vercel = JSON.parse(await readFile(new URL("../../../../../vercel.json", import.meta.url), "utf8"));
    expect(vercel.crons ?? []).toEqual([]);
  });
});
