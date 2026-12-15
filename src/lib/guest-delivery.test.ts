/**
 * #626 seam 4 (spec #620, "Guests"): a Guest's email works like everyone's. Their two fixed emails (#212) are gone;
 * taken on, Closed and the rest reach them as ordinary items through their email digest, under their own settings,
 * which start with All activity on. Driven through the real actions, then a digest run with the recording stand-in
 * and a controlled `now`. Real database, member rows; nothing touches the network.
 */
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setMembers } from "@/test/member-fixtures";
import { requireTestDatabase } from "@/test/test-database";
import { createInMemoryEmailPause } from "./email-pause";
import { mentionToken } from "./comment-mentions";
import { recordingMessenger } from "./messenger";

const ORG = "org_guest_delivery";
const [GUEST, MEMBER, REVIEWER] = ["guest_delivery_guest", "guest_delivery_member", "guest_delivery_reviewer"];
const APP = "https://lane.example.test";

const session = vi.hoisted(() => ({
  userId: "guest_delivery_member",
  orgId: "org_guest_delivery",
  role: "member" as const,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: vi.fn(),
}));
vi.mock("./session", () => ({ readSession: async () => ({ ...session }) }));

const url = new URL(process.env.DATABASE_URL!);
requireTestDatabase(process.env.DATABASE_URL);
const connection = postgres(url.toString(), { max: 2, prepare: false, onnotice: () => {} });

beforeAll(async () => {
  await connection`insert into organizations(id,name,slug) values (${ORG},'Acme','guest-delivery')`;
  for (const id of [GUEST, MEMBER, REVIEWER])
    await connection`insert into profiles(id,full_name,email) values (${id},${"Name " + id},${id + "@example.test"})`;
});
beforeEach(async () => {
  vi.stubEnv("BETTER_AUTH_SECRET", "made-up-guest-delivery-secret-of-32-characters");
  await setMembers(ORG, { [GUEST]: "guest", [MEMBER]: "member", [REVIEWER]: "member" });
  await connection`update member set created_at = now() - interval '1 day' where organization_id = ${ORG}`;
  session.userId = MEMBER;
  session.role = "member";
  await connection`delete from delivery_preferences where org_id = ${ORG}`;
});
afterEach(() => vi.unstubAllEnvs());
// Closed Requests can't be deleted; the database is rebuilt every run.
afterAll(() => connection.end());

/** A digest run in this workspace, `minutes` from now. */
async function digestAfter(minutes: number) {
  const messenger = recordingMessenger();
  await (await import("./inbox-delivery")).deliverDigests(ORG, {
    now: new Date(Date.now() + minutes * 60_000),
    messenger,
    appUrl: APP,
    emailPause: createInMemoryEmailPause(),
    cutoff: new Date(0),
  });
  return messenger.messages.filter((message) => message.to === `${GUEST}@example.test`);
}
async function submission(title = "Dark mode for the dashboard", createdBy = GUEST) {
  const [row] =
    await connection`insert into requests(org_id,title,description,created_by,guest_submission) values (${ORG},${title},'The dashboard is too bright at night.',${createdBy},${createdBy === GUEST}) returning id`;
  return row.id as string;
}
const revision = async (id: string) =>
  (await connection`select agreement_revision from requests where id=${id}`)[0].agreement_revision as number;
const change = async (id: string) => ({
  orgId: ORG,
  requestId: id,
  expectedRevision: await revision(id),
  operationId: randomUUID(),
});
const comment = (body: string) => {
  const form = new FormData();
  form.set("body", body);
  return form;
};
const events = (text: string) => text.split("\n").filter((line) => line.startsWith("Name "));

describe("a Guest's email digest", () => {
  it("brings taken on, the work and Closed for their own submission, and nothing about anyone else's", async () => {
    const id = await submission();
    const theirs = await submission("Someone else's Request", MEMBER);
    const { takeOnGuestSubmission } = await import("@/app/(app)/requests/[id]/take-on-actions");
    const { addComment, pickUpRequest } = await import("@/app/(app)/requests/[id]/actions");
    const { changeRequestOutcome } = await import("@/app/(app)/requests/[id]/outcome-actions");

    expect(await takeOnGuestSubmission(await change(id))).toMatchObject({ success: true });
    await connection`update requests set no_measurable_impact_reason='Housekeeping' where id=${id}`;
    expect(await pickUpRequest(id, { orgId: ORG })).toMatchObject({ success: true });
    expect(
      await addComment(id, comment(`${mentionToken(GUEST)} does this cover the settings page too?`), { orgId: ORG }),
    ).toMatchObject({ success: true });
    expect(await addComment(theirs, comment("Not the Guest's business"), { orgId: ORG })).toMatchObject({
      success: true,
    });
    expect(
      await changeRequestOutcome(await change(id), {
        kind: "exception",
        reasonCode: "other",
        reason: "Done another way",
      }),
    ).toMatchObject({ success: true });

    const [digest, ...more] = await digestAfter(31);
    expect(more).toEqual([]);
    expect(events(digest.text)).toEqual([
      "Name guest_delivery_member closed it without a result",
      "Name guest_delivery_member mentioned you",
      "Name guest_delivery_member picked it up",
      "Name guest_delivery_member took it on",
    ]);
    expect(digest.text).toContain("@Name guest_delivery_guest does this cover the settings page too?");
    expect(digest.text).not.toContain("Someone else's Request");

    // A Correction afterwards makes no item, so nothing more goes.
    expect(
      await changeRequestOutcome(await change(id), {
        kind: "correction",
        field: "reason",
        correction: "Done another way, by the support team",
        reason: "Clearer",
      }),
    ).toMatchObject({ success: true });
    expect(await digestAfter(120)).toEqual([]);
  });

  it("sends nothing to a Guest who switched notifications off", async () => {
    const id = await submission();
    await connection`insert into delivery_preferences(org_id,user_id,channel) values (${ORG},${GUEST},'off')`;
    const { takeOnGuestSubmission } = await import("@/app/(app)/requests/[id]/take-on-actions");
    expect(await takeOnGuestSubmission(await change(id))).toMatchObject({ success: true });
    expect(await digestAfter(31)).toEqual([]);
  });
});
