/**
 * #626 seam 4: one workspace for the email digest's tests, with a person in each of the three roles (and Sam, the
 * Member whose actions make the items), all joined long before the items. Each test file names its own workspace, so
 * the files run side by side on the one test database. The caller mocks the session module (`vi.mock`), as every
 * delivery test does.
 */
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, vi } from "vitest";
import { createInMemoryEmailPause } from "@/lib/email-pause";
import type { DeliveryRun } from "@/lib/inbox-delivery";
import { recordingMessenger, type Messenger, type OutgoingMessage } from "@/lib/messenger";
import { setMembers } from "./member-fixtures";
import { requireTestDatabase } from "./test-database";

export const APP = "https://lane.example.test";
/** When the first item of each case happens. Everyone joined long before. */
export const T0 = new Date("2026-10-28T12:00:00Z");
export const JOINED = new Date("2026-01-01T00:00:00Z");
export const minutes = (n: number) => new Date(T0.getTime() + n * 60_000);
export const address = (userId: string) => `${userId}@example.test`;

/** A real Email sender (outcome "sent"), so the run reads the pause. */
export function sender(): Messenger & { messages: OutgoingMessage[] } {
  const messages: OutgoingMessage[] = [];
  return {
    outcome: "sent",
    messages,
    async send(message) {
      messages.push(message);
      return { ok: true };
    },
  };
}

/** `name` keeps this file's workspace and people apart from every other file's. */
export function digestWorkspace(name: string) {
  const ORG = `org_email_digest_${name}`;
  const [ADMIN, MEMBER, VIEWER, UNKNOWN, SAM] = ["admin", "member", "viewer", "unknown", "sam"].map(
    (role) => `digest_${name}_${role}`,
  );
  const NAMES: Record<string, string> = {
    [ADMIN]: "Asha Admin",
    [MEMBER]: "Mira Member",
    [VIEWER]: "Vik Viewer",
    [UNKNOWN]: "Olive Owner",
    [SAM]: "Sam Lee",
  };

  requireTestDatabase(process.env.DATABASE_URL);
  const connection = postgres(new URL(process.env.DATABASE_URL!).toString(), {
    max: 1,
    prepare: false,
    onnotice: () => {},
  });

  async function request(title: string, createdBy = MEMBER, values: { reviewers?: unknown[] } = {}) {
    const [{ id }] =
      await connection`insert into requests(org_id,title,description,created_by,created_at) values (${ORG},${title},'Fixture',${createdBy},${JOINED}) returning id`;
    if (values.reviewers)
      await connection`insert into request_agreements(request_id,org_id,reviewers) values (${id},${ORG},${connection.json(values.reviewers as never)})`;
    return id as string;
  }
  /** The Request's saved number, as its code shows it. */
  const code = async (id: string) =>
    (await connection`select request_number from requests where id = ${id}`)[0].request_number as number;
  /** A stored Inbox item for `userId`, made at `at` by `actor`. */
  async function item(
    userId: string,
    type: string,
    requestId: string,
    at: Date,
    actor = SAM,
    detail: string | null = null,
  ) {
    const [{ id }] =
      await connection`insert into notifications(user_id,org_id,type,request_id,actor_id,detail,created_at) values (${userId},${ORG},${type},${requestId},${actor},${detail},${at}) returning id`;
    return id as string;
  }
  /**
   * A comment by Sam and the item it made for each of `people`, in one moment, as addComment writes them: each item's
   * detail is the comment's id.
   */
  async function commented(
    people: string | string[],
    type: "comment_added" | "mentioned",
    requestId: string,
    at: Date,
    body: string,
  ) {
    const [comment] =
      await connection`insert into comments(request_id,author_id,body,created_at) values (${requestId},${SAM},${body},${at}) returning id`;
    const ids = [];
    for (const userId of [people].flat()) ids.push(await item(userId, type, requestId, at, SAM, comment.id));
    return ids[0];
  }
  const review = (userId: string, askedBy = MEMBER, note = "") => ({
    id: randomUUID(),
    nominee: { kind: "member", userId },
    displayNameAtSelection: NAMES[userId],
    addedBy: askedBy,
    note,
    decision: null,
  });
  /** A review asked of `userId` at `at`: the stored ask dates the Needs-you item. */
  async function askedToReview(userId: string, at: Date, title = "Review me", note = "") {
    const id = await request(title, MEMBER, { reviewers: [review(userId, MEMBER, note)] });
    await item(userId, "review_requested", id, at, MEMBER);
    return id;
  }
  const prefer = (
    userId: string,
    values: { channel?: string; allActivity?: boolean | null; onSince?: Date | null; activitySince?: Date | null },
  ) =>
    connection`insert into delivery_preferences(org_id,user_id,channel,all_activity,notifications_on_since,all_activity_on_since)
      values (${ORG},${userId},${values.channel ?? "email"},${values.allActivity ?? null},${values.onSince ?? null},${values.activitySince ?? null})
      on conflict (org_id,user_id) do update set channel = excluded.channel, all_activity = excluded.all_activity,
        notifications_on_since = excluded.notifications_on_since, all_activity_on_since = excluded.all_activity_on_since`;

  beforeAll(async () => {
    await connection`insert into organizations(id,name,slug) values (${ORG},'Acme Design',${ORG.replaceAll("_", "-")})`;
    for (const id of Object.keys(NAMES))
      await connection`insert into profiles(id,full_name,email) values (${id},${NAMES[id]},${address(id)})`;
  });
  beforeEach(async () => {
    vi.stubEnv("BETTER_AUTH_SECRET", "made-up-digest-test-secret-of-32-characters-long");
    await setMembers(ORG, {
      [ADMIN]: "admin",
      [MEMBER]: "member",
      [VIEWER]: "viewer",
      // A stored role Lane doesn't know, which grants nothing.
      [UNKNOWN]: "owner",
      [SAM]: "member",
    });
    await connection`update member set created_at = ${JOINED} where organization_id = ${ORG}`;
    await connection`delete from delivery_preferences where org_id = ${ORG}`;
    await connection`delete from delivery_log where org_id = ${ORG}`;
    await connection`delete from notifications where org_id = ${ORG}`;
    await connection`delete from requests where org_id = ${ORG} and status in ('open','in_progress','done') and release_state is null`;
  });
  afterEach(() => vi.unstubAllEnvs());
  afterAll(() => connection.end());

  /** One digest run over this workspace at `now`, with the recording stand-in unless a messenger is given. */
  async function run(now: Date, options: Partial<DeliveryRun> = {}) {
    const messenger = (options.messenger ?? recordingMessenger()) as ReturnType<typeof recordingMessenger>;
    const { deliverDigests } = await import("@/lib/inbox-delivery");
    const report = await deliverDigests(ORG, {
      now,
      appUrl: APP,
      emailPause: createInMemoryEmailPause(),
      cutoff: JOINED,
      ...options,
      messenger,
    });
    return { report, messages: messenger.messages ?? [] };
  }
  const to = (messages: OutgoingMessage[], userId: string) => messages.filter((m) => m.to === address(userId));

  return {
    ORG,
    ADMIN,
    MEMBER,
    VIEWER,
    UNKNOWN,
    SAM,
    connection,
    request,
    code,
    item,
    commented,
    review,
    askedToReview,
    prefer,
    run,
    to,
  };
}
